import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requireMfaVerified, requireRole } from '../../middleware/rbacMiddleware.js';
import { catalogService } from './catalog.service.js';

const createStoreSchema = z
  .object({
    name: z.string().trim().min(2).max(150),
    slug: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(1000).optional(),
  })
  .strict();

const updateStoreSchema = z
  .object({
    name: z.string().trim().min(2).max(150).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    status: z.enum(['ACTIVE', 'SUSPENDED', 'ARCHIVED']).optional(),
  })
  .strict();

const createProductSchema = z
  .object({
    storeId: z.string().uuid(),
    name: z.string().trim().min(2).max(180),
    slug: z.string().trim().min(2).max(140).optional(),
    description: z.string().trim().max(2000).optional(),
    price: z.number().nonnegative(),
    currency: z.string().trim().length(3).optional(),
    stockQuantity: z.number().int().min(0).optional(),
    status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
  })
  .strict();

const updateProductSchema = z
  .object({
    name: z.string().trim().min(2).max(180).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    price: z.number().nonnegative().optional(),
    stockQuantity: z.number().int().min(0).optional(),
    status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
  })
  .strict();

const storeIdParam = z.object({ storeId: z.string().uuid() });
const productIdParam = z.object({ productId: z.string().uuid() });

export const storesRouter: Router = Router();
export const catalogProductsRouter: Router = Router();

// STORES
storesRouter.get('/', requireAuth, async (req: Request, res: Response) => {
  const mineOnly = req.query.mine === 'true';
  const stores = await catalogService.listStores(req.user!, { mineOnly });
  res.status(200).json({ success: true, data: { stores }, meta: { total: stores.length }, error: null });
});

storesRouter.post(
  '/',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireMfaVerified,
  async (req: Request, res: Response) => {
    const payload = createStoreSchema.parse(req.body);
    const store = await catalogService.createStore(req.user!, payload);
    res.status(201).json({ success: true, data: { store }, meta: null, error: null });
  },
);

storesRouter.patch(
  '/:storeId',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireMfaVerified,
  async (req: Request, res: Response) => {
    const { storeId } = storeIdParam.parse(req.params);
    const payload = updateStoreSchema.parse(req.body);
    const store = await catalogService.updateStore(req.user!, storeId, payload);
    res.status(200).json({ success: true, data: { store }, meta: null, error: null });
  },
);

// PRODUCTS — USER, ADMIN, SUPER_ADMIN can browse published products + owner details
catalogProductsRouter.get('/', requireAuth, async (req: Request, res: Response) => {
  const storeId = typeof req.query.storeId === 'string' ? req.query.storeId : undefined;
  const ownerUserId = typeof req.query.ownerUserId === 'string' ? req.query.ownerUserId : undefined;
  const products = await catalogService.listProducts({ storeId, ownerUserId });
  res.status(200).json({ success: true, data: { products }, meta: { total: products.length }, error: null });
});

catalogProductsRouter.get('/:productId', requireAuth, async (req: Request, res: Response) => {
  const { productId } = productIdParam.parse(req.params);
  const product = await catalogService.getProductDetail(productId);
  res.status(200).json({ success: true, data: { product }, meta: null, error: null });
});

// Strict owner-only product write/delete (RBAC + MFA + ABAC + PostgreSQL RLS)
catalogProductsRouter.post(
  '/',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireMfaVerified,
  async (req: Request, res: Response) => {
    const payload = createProductSchema.parse(req.body);
    const product = await catalogService.createProduct(req.user!, payload);
    res.status(201).json({ success: true, data: { product }, meta: null, error: null });
  },
);

catalogProductsRouter.patch(
  '/:productId',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireMfaVerified,
  async (req: Request, res: Response) => {
    const { productId } = productIdParam.parse(req.params);
    const payload = updateProductSchema.parse(req.body);
    const product = await catalogService.updateProduct(req.user!, productId, payload);
    res.status(200).json({ success: true, data: { product }, meta: null, error: null });
  },
);

catalogProductsRouter.delete(
  '/:productId',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireMfaVerified,
  async (req: Request, res: Response) => {
    const { productId } = productIdParam.parse(req.params);
    const result = await catalogService.deleteProduct(req.user!, productId);
    res.status(200).json({ success: true, data: result, meta: null, error: null });
  },
);
