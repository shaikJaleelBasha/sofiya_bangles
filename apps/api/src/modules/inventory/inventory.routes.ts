import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getSupabaseAdminClient } from '../../config/supabase.js';
import { ConflictError, DatabaseError, loggingService } from '../../logging/index.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requireRole, verifyStoreAccess } from '../../middleware/rbacMiddleware.js';

const adjustStockSchema = z.object({
  store_id: z.string().uuid(),
  variant_id: z.string().uuid(),
  operation: z.enum(['add', 'update', 'reduce']),
  quantity: z.number().int().min(0),
  reason: z.string().min(3).max(300),
});

export class InventoryService {
  public async adjustStock(
    actorId: string,
    actorRole: string,
    input: z.infer<typeof adjustStockSchema>,
  ): Promise<Record<string, unknown>> {
    const supabase = getSupabaseAdminClient();
    const action =
      input.operation === 'add'
        ? 'STOCK_ADDED'
        : input.operation === 'reduce'
          ? 'STOCK_REDUCED'
          : 'STOCK_UPDATED';

    if (supabase) {
      const { data: current, error: readErr } = await supabase
        .from('inventory_balances')
        .select('variant_id, quantity_on_hand')
        .eq('variant_id', input.variant_id)
        .maybeSingle();

      if (readErr) {
        throw new DatabaseError(`Failed to read stock: ${readErr.message}`, readErr, 'InventoryService');
      }

      const existingQty = Number(current?.quantity_on_hand ?? 0);
      const nextQty =
        input.operation === 'add'
          ? existingQty + input.quantity
          : input.operation === 'reduce'
            ? existingQty - input.quantity
            : input.quantity;

      if (nextQty < 0) {
        throw new ConflictError(
          'Stock cannot become negative',
          'INSUFFICIENT_STOCK',
          { available: existingQty, requestedReduction: input.quantity },
          'InventoryService',
        );
      }

      const { error: updateErr } = await supabase
        .from('inventory_balances')
        .upsert({ variant_id: input.variant_id, quantity_on_hand: nextQty });

      if (updateErr) {
        throw new DatabaseError(`Failed to update stock: ${updateErr.message}`, updateErr, 'InventoryService');
      }

      await loggingService.recordAudit({
        action,
        entityType: 'inventory_balance',
        entityId: input.variant_id,
        actorId,
        actorRole,
        critical: true,
        changeSet: { before: existingQty, after: nextQty, delta: nextQty - existingQty },
        metadata: { storeId: input.store_id, reason: input.reason },
      });

      return { variant_id: input.variant_id, quantity_on_hand: nextQty, action };
    }

    await loggingService.recordAudit({
      action,
      entityType: 'inventory_balance',
      entityId: input.variant_id,
      actorId,
      actorRole,
      critical: true,
      changeSet: { operation: input.operation, quantity: input.quantity },
      metadata: { storeId: input.store_id, reason: input.reason },
    });

    return { variant_id: input.variant_id, operation: input.operation, quantity: input.quantity, action };
  }
}

export const inventoryService = new InventoryService();
export const inventoryRouter: Router = Router();

inventoryRouter.post(
  '/adjustments',
  requireAuth,
  requireRole('ADMIN', 'SUPER_ADMIN', 'SELLER'),
  verifyStoreAccess,
  async (req: Request, res: Response) => {
    const body = adjustStockSchema.parse(req.body);
    const result = await inventoryService.adjustStock(req.user!.id, req.user!.role, body);
    res.status(200).json({ success: true, data: result, meta: null, error: null });
  },
);
