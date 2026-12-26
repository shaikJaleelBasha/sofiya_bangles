import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  dbLogTransport,
  logQueryService,
  ValidationError,
} from '../../logging/index.js';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requireRole } from '../../middleware/rbacMiddleware.js';

const baseQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  environment: z.enum(['development', 'test', 'staging', 'production']).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  requestId: z.string().min(1).max(64).optional(),
  traceId: z.string().min(1).max(64).optional(),
});

const appLogsQuerySchema = baseQuerySchema.extend({
  level: z.enum(['FATAL', 'ERROR', 'WARN', 'INFO', 'DEBUG', 'TRACE']).optional(),
  statusCode: z.coerce.number().int().min(100).max(599).optional(),
  ipAddress: z.string().min(1).max(64).optional(),
  userId: z.string().uuid().optional(),
  endpoint: z.string().min(1).max(200).optional(),
});

const securityEventsQuerySchema = baseQuerySchema.extend({
  eventType: z.string().min(1).max(80).optional(),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  ipAddress: z.string().min(1).max(64).optional(),
  actorId: z.string().uuid().optional(),
});

const auditLogsQuerySchema = baseQuerySchema.extend({
  action: z.string().min(1).max(80).optional(),
  entityType: z.string().min(1).max(80).optional(),
  entityId: z.string().min(1).max(120).optional(),
  actorId: z.string().uuid().optional(),
});

function handleQueryError(err: unknown): never {
  if (err instanceof Error && (err.message.startsWith('INVALID_DATE_RANGE') || err.message.startsWith('DATE_RANGE_EXCEEDED'))) {
    throw new ValidationError(err.message, undefined, 'AdminLogsController');
  }
  throw err;
}

export const adminLogsRouter: Router = Router();

// Strictly restrict internal observability endpoints to authenticated admins/super-admins
adminLogsRouter.use(requireAuth, requireRole('ADMIN', 'SUPER_ADMIN'));

adminLogsRouter.get('/', async (req: Request, res: Response) => {
  const filters = appLogsQuerySchema.parse(req.query);
  try {
    const result = await logQueryService.getApplicationLogs(filters);
    res.status(200).json({
      success: true,
      data: result.items,
      meta: { page: result.page, pageSize: result.pageSize, total: result.total },
      error: null,
    });
  } catch (err) {
    handleQueryError(err);
  }
});

adminLogsRouter.get('/errors', async (req: Request, res: Response) => {
  const filters = appLogsQuerySchema.parse(req.query);
  try {
    const result = await logQueryService.getErrorLogs(filters);
    res.status(200).json({
      success: true,
      data: result.items,
      meta: { page: result.page, pageSize: result.pageSize, total: result.total },
      error: null,
    });
  } catch (err) {
    handleQueryError(err);
  }
});

adminLogsRouter.get('/security', async (req: Request, res: Response) => {
  const filters = securityEventsQuerySchema.parse(req.query);
  try {
    const result = await logQueryService.getSecurityEvents(filters);
    res.status(200).json({
      success: true,
      data: result.items,
      meta: { page: result.page, pageSize: result.pageSize, total: result.total },
      error: null,
    });
  } catch (err) {
    handleQueryError(err);
  }
});

adminLogsRouter.get('/audit', async (req: Request, res: Response) => {
  const filters = auditLogsQuerySchema.parse(req.query);
  try {
    const result = await logQueryService.getAuditLogs(filters);
    res.status(200).json({
      success: true,
      data: result.items,
      meta: { page: result.page, pageSize: result.pageSize, total: result.total },
      error: null,
    });
  } catch (err) {
    handleQueryError(err);
  }
});

adminLogsRouter.get('/queue-metrics', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: dbLogTransport.getMetrics(),
    meta: null,
    error: null,
  });
});
