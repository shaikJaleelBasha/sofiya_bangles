import type { NextFunction, Request, Response } from 'express';
import { AuthorizationError, loggingService } from '../logging/index.js';

/**
 * Enforces role-based authorization and logs ACCESS_DENIED / PERMISSION_DENIED events.
 */
export function requireRole(...allowedRoles: string[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const user = req.user;
    if (!user) {
      await loggingService.recordSecurityEvent({
        eventType: 'ACCESS_DENIED',
        severity: 'MEDIUM',
        description: 'Unauthenticated access attempt to role-protected route',
      });
      next(new AuthorizationError('Authentication context required'));
      return;
    }

    if (!allowedRoles.includes(user.role)) {
      await loggingService.recordSecurityEvent({
        eventType: 'PERMISSION_DENIED',
        severity: 'HIGH',
        description: `Role "${user.role}" attempted restricted action requiring [${allowedRoles.join(', ')}]`,
        actorId: user.id,
        actorRole: user.role,
        metadata: { requiredRoles: allowedRoles },
      });
      await loggingService.recordAudit({
        action: 'PERMISSION_DENIED',
        entityType: 'endpoint',
        entityId: req.originalUrl,
        actorId: user.id,
        actorRole: user.role,
        status: 'failure',
        metadata: { requiredRoles: allowedRoles },
      });
      next(new AuthorizationError('Insufficient role permissions for this resource'));
      return;
    }

    next();
  };
}

/**
 * Anti-IDOR multi-tenant store isolation guard.
 */
export async function verifyStoreAccess(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const user = req.user;
  if (!user) {
    next(new AuthorizationError('Authentication context required'));
    return;
  }

  if (user.role === 'admin') {
    next();
    return;
  }

  const targetStoreId =
    (typeof req.params.storeId === 'string' && req.params.storeId) ||
    (typeof (req.body as Record<string, unknown> | undefined)?.store_id === 'string' &&
      String((req.body as Record<string, unknown>).store_id)) ||
    undefined;

  if (!targetStoreId || !user.storeIds.includes(targetStoreId)) {
    await loggingService.recordSecurityEvent({
      eventType: 'ACCESS_DENIED',
      severity: 'HIGH',
      description: 'Cross-tenant or unauthorized store access attempt blocked',
      actorId: user.id,
      actorRole: user.role,
      metadata: { targetStoreId: targetStoreId ?? null },
    });
    await loggingService.recordAudit({
      action: 'ACCESS_DENIED',
      entityType: 'store',
      entityId: targetStoreId ?? null,
      actorId: user.id,
      actorRole: user.role,
      status: 'failure',
    });
    next(new AuthorizationError('You are not authorized to access this store'));
    return;
  }

  next();
}
