import { Router } from 'express';
import { adminLogsRouter } from '../modules/admin-logs/adminLogs.routes.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { governanceAuthRouter } from '../modules/auth/governance.routes.js';
import { catalogProductsRouter, storesRouter } from '../modules/catalog/catalog.routes.js';
import { inventoryRouter } from '../modules/inventory/inventory.routes.js';
import { productsRouter } from '../modules/products/products.routes.js';
import { salesRouter } from '../modules/sales/sales.routes.js';
import { healthRouter } from './health.routes.js';

export const apiV1Router: Router = Router();

apiV1Router.use('/health', healthRouter);
apiV1Router.use('/auth', authRouter);
apiV1Router.use('/auth', governanceAuthRouter);
apiV1Router.use('/stores', storesRouter);
apiV1Router.use('/products', catalogProductsRouter);
apiV1Router.use('/seller/products', productsRouter);
apiV1Router.use('/seller/inventory', inventoryRouter);
apiV1Router.use('/seller/sales', salesRouter);
apiV1Router.use('/admin/logs', adminLogsRouter);
