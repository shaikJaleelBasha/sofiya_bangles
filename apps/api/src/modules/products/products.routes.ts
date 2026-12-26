import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requireRole, verifyStoreAccess } from '../../middleware/rbacMiddleware.js';
import { productsService } from './products.service.js';

const createProductSchema = z.object({
  store_id: z.string().uuid(),
  name: z.string().min(2).max(160),
  description: z.string().max(2000).optional(),
});

const updateProductSchema = z.object({
  name: z.string().min(2).max(160).optional(),
  description: z.string().max(2000).optional(),
  status: z.enum(['active', 'archived']).optional(),
});

const idParamSchema = z.object({ id: z.string().uuid() });

export const productsRouter: Router = Router();

productsRouter.post(
  '/',
  requireAuth,
  requireRole('ADMIN', 'SUPER_ADMIN', 'SELLER'),
  verifyStoreAccess,
  async (req: Request, res: Response) => {
    const body = createProductSchema.parse(req.body);
    const product = await productsService.createProduct(req.user!.id, req.user!.role, body);
    res.status(201).json({ success: true, data: product, meta: null, error: null });
  },
);

productsRouter.patch(
  '/:id',
  requireAuth,
  requireRole('ADMIN', 'SUPER_ADMIN', 'SELLER'),
  async (req: Request, res: Response) => {
    const { id } = idParamSchema.parse(req.params);
    const body = updateProductSchema.parse(req.body);
    const product = await productsService.updateProduct(
      id,
      req.user!.id,
      req.user!.role,
      body,
      req.user!.storeIds,
    );
    res.status(200).json({ success: true, data: product, meta: null, error: null });
  },
);

productsRouter.delete(
  '/:id',
  requireAuth,
  requireRole('ADMIN', 'SUPER_ADMIN', 'SELLER'),
  async (req: Request, res: Response) => {
    const { id } = idParamSchema.parse(req.params);
    const result = await productsService.deleteProduct(
      id,
      req.user!.id,
      req.user!.role,
      req.user!.storeIds,
    );
    res.status(200).json({ success: true, data: result, meta: null, error: null });
  },
);
