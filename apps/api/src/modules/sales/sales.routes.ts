import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { getSupabaseAdminClient } from '../../config/supabase.js';
import {
  AuthorizationError,
  DatabaseError,
  loggingService,
  NotFoundError,
} from '../../logging/index.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requireRole, verifyStoreAccess } from '../../middleware/rbacMiddleware.js';
import { isAdminRole } from '../auth/auth.constants.js';

const createSaleSchema = z.object({
  store_id: z.string().uuid(),
  variant_id: z.string().uuid(),
  quantity: z.number().int().min(1),
  unit_selling_price: z.number().positive(),
  payment_method: z.enum(['cash', 'upi', 'card', 'bank_transfer']).default('cash'),
});

const updateSaleSchema = z.object({
  status: z.enum(['confirmed', 'completed', 'refunded']),
  note: z.string().max(300).optional(),
});

const idParamSchema = z.object({ id: z.string().uuid() });

export class SalesService {
  public async createSale(
    actorId: string,
    actorRole: string,
    input: z.infer<typeof createSaleSchema>,
  ): Promise<Record<string, unknown>> {
    const supabase = getSupabaseAdminClient();

    if (supabase) {
      const { data: saleId, error } = await supabase.rpc('record_confirmed_sale', {
        p_store_id: input.store_id,
        p_seller_profile_id: actorId,
        p_variant_id: input.variant_id,
        p_quantity: input.quantity,
        p_selling_price: input.unit_selling_price,
        p_payment_method: input.payment_method,
      });

      if (error) {
        throw new DatabaseError(`Sale transaction failed: ${error.message}`, error, 'SalesService');
      }

      await loggingService.recordAudit({
        action: 'SALE_CREATED',
        entityType: 'sale',
        entityId: String(saleId),
        actorId,
        actorRole,
        critical: true,
        changeSet: {
          variant_id: input.variant_id,
          quantity: input.quantity,
          unit_selling_price: input.unit_selling_price,
          payment_method: input.payment_method,
        },
        metadata: { storeId: input.store_id },
      });

      return { sale_id: saleId, status: 'completed' };
    }

    const fallbackSaleId = crypto.randomUUID();
    await loggingService.recordAudit({
      action: 'SALE_CREATED',
      entityType: 'sale',
      entityId: fallbackSaleId,
      actorId,
      actorRole,
      critical: true,
      changeSet: {
        variant_id: input.variant_id,
        quantity: input.quantity,
        unit_selling_price: input.unit_selling_price,
        payment_method: input.payment_method,
      },
      metadata: { storeId: input.store_id },
    });

    return { sale_id: fallbackSaleId, status: 'completed' };
  }

  public async updateSale(
    saleId: string,
    actorId: string,
    actorRole: string,
    input: z.infer<typeof updateSaleSchema>,
    allowedStoreIds: string[] = [],
  ): Promise<Record<string, unknown>> {
    const supabase = getSupabaseAdminClient();
    const action = input.status === 'refunded' ? 'SALE_CANCELLED' : 'SALE_UPDATED';

    if (supabase) {
      if (!isAdminRole(actorRole)) {
        const { data: existing, error: readErr } = await supabase
          .from('sales')
          .select('id, store_id')
          .eq('id', saleId)
          .maybeSingle();

        if (readErr) {
          throw new DatabaseError(`Failed to verify sale ownership: ${readErr.message}`, readErr, 'SalesService');
        }
        if (!existing) {
          throw new NotFoundError('Sale not found', { saleId }, 'SalesService');
        }

        const storeId = (existing as { store_id?: string }).store_id;
        if (!storeId || !allowedStoreIds.includes(storeId)) {
          await loggingService.recordSecurityEvent({
            eventType: 'ACCESS_DENIED',
            severity: 'HIGH',
            description: 'Cross-tenant sale modification attempt blocked',
            actorId,
            actorRole,
            metadata: { saleId, targetStoreId: storeId ?? null },
          });
          await loggingService.recordAudit({
            action: 'ACCESS_DENIED',
            entityType: 'sale',
            entityId: saleId,
            actorId,
            actorRole,
            status: 'failure',
            metadata: { targetStoreId: storeId ?? null },
          });
          throw new AuthorizationError('You are not authorized to modify this sale', undefined, 'SalesService');
        }
      }

      const { data, error } = await supabase
        .from('sales')
        .update({ status: input.status })
        .eq('id', saleId)
        .select('id, status')
        .maybeSingle();

      if (error) {
        throw new DatabaseError(`Failed to update sale: ${error.message}`, error, 'SalesService');
      }
      if (!data) {
        throw new NotFoundError('Sale not found', { saleId }, 'SalesService');
      }
    }

    await loggingService.recordAudit({
      action,
      entityType: 'sale',
      entityId: saleId,
      actorId,
      actorRole,
      critical: true,
      changeSet: { status: input.status, note: input.note ?? null },
    });

    return { sale_id: saleId, status: input.status };
  }
}

export const salesService = new SalesService();
export const salesRouter: Router = Router();

salesRouter.post(
  '/',
  requireAuth,
  requireRole('ADMIN', 'SUPER_ADMIN', 'SELLER'),
  verifyStoreAccess,
  async (req: Request, res: Response) => {
    const body = createSaleSchema.parse(req.body);
    const result = await salesService.createSale(req.user!.id, req.user!.role, body);
    res.status(201).json({ success: true, data: result, meta: null, error: null });
  },
);

salesRouter.patch(
  '/:id',
  requireAuth,
  requireRole('ADMIN', 'SUPER_ADMIN', 'SELLER'),
  async (req: Request, res: Response) => {
    const { id } = idParamSchema.parse(req.params);
    const body = updateSaleSchema.parse(req.body);
    const result = await salesService.updateSale(
      id,
      req.user!.id,
      req.user!.role,
      body,
      req.user!.storeIds,
    );
    res.status(200).json({ success: true, data: result, meta: null, error: null });
  },
);
