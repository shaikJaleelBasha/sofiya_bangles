import type { NextFunction, Request, Response } from 'express';
import { AuthorizationError, loggingService } from '../logging/index.js';
import {
  getPermissionsForRole,
  isAdminRole,
  normalizeRole,
  type AuthPermission,
} from '../modules/auth/auth.constants.js';
import {
  recordAuthorizationFailureMetric,
  withAuthSpan,
} from '../modules/auth/auth.telemetry.js';

/**
 * Enforces role-based authorization (RBAC) across the 5 platform roles:
 * USER, BUYER, SELLER, ADMIN, SUPER_ADMIN (normalizing legacy lowercase aliases).
 */
export function requireRole(...allowedRoles: string[]) {
  const normalizedAllowed = allowedRoles
    .map((role) => normalizeRole(role))
    .filter((role): role is NonNullable<typeof role> => role !== null);

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      await withAuthSpan(
        'auth.authorization.check',
        {
          'auth.operation': 'require_role',
          'auth.required_role': normalizedAllowed.join(','),
          ...(req.user?.id ? { 'auth.user_id': req.user.id } : {}),
          ...(req.user?.role ? { 'auth.role': req.user.role } : {}),
        },
        async () => {
          const user = req.user;
          if (!user) {
            recordAuthorizationFailureMetric('unauthenticated');
            await loggingService.recordSecurityEvent({
              eventType: 'ACCESS_DENIED',
              severity: 'MEDIUM',
              description: 'Unauthenticated access attempt to role-protected route',
            });
            throw new AuthorizationError('Authentication context required');
          }

          const normalizedUserRole = normalizeRole(user.role);
          if (!normalizedUserRole || !normalizedAllowed.includes(normalizedUserRole)) {
            recordAuthorizationFailureMetric('role_denied', user.role);
            await loggingService.recordSecurityEvent({
              eventType: 'PERMISSION_DENIED',
              severity: 'HIGH',
              description: `Role "${user.role}" attempted restricted action requiring [${normalizedAllowed.join(', ')}]`,
              actorId: user.id,
              actorRole: user.role,
              metadata: { requiredRoles: normalizedAllowed },
            });
            await loggingService.recordAudit({
              action: 'PERMISSION_DENIED',
              entityType: 'endpoint',
              entityId: req.originalUrl,
              actorId: user.id,
              actorRole: user.role,
              status: 'failure',
              metadata: { requiredRoles: normalizedAllowed },
            });
            throw new AuthorizationError('Insufficient role permissions for this resource');
          }
        },
      );
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Enforces fine-grained permission-based authorization (all listed permissions required).
 */
export function requirePermission(...requiredPermissions: AuthPermission[]) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      await withAuthSpan(
        'auth.authorization.check',
        {
          'auth.operation': 'require_permission',
          'auth.required_permission': requiredPermissions.join(','),
          ...(req.user?.id ? { 'auth.user_id': req.user.id } : {}),
          ...(req.user?.role ? { 'auth.role': req.user.role } : {}),
        },
        async () => {
          const user = req.user;
          if (!user) {
            recordAuthorizationFailureMetric('unauthenticated');
            throw new AuthorizationError('Authentication context required');
          }

          const granted = new Set<string>(
            user.permissions && user.permissions.length > 0
              ? user.permissions
              : getPermissionsForRole(user.role),
          );

          const missing = requiredPermissions.filter((perm) => !granted.has(perm));
          if (missing.length > 0) {
            recordAuthorizationFailureMetric('permission_denied', user.role);
            await loggingService.recordSecurityEvent({
              eventType: 'PERMISSION_DENIED',
              severity: 'HIGH',
              description: `Role "${user.role}" lacks required permissions [${missing.join(', ')}]`,
              actorId: user.id,
              actorRole: user.role,
              metadata: { missingPermissions: missing },
            });
            await loggingService.recordAudit({
              action: 'PERMISSION_DENIED',
              entityType: 'endpoint',
              entityId: req.originalUrl,
              actorId: user.id,
              actorRole: user.role,
              status: 'failure',
              metadata: { missingPermissions: missing },
            });
            throw new AuthorizationError('Insufficient permissions for this action');
          }
        },
      );
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Enforces resource ownership (or ADMIN/SUPER_ADMIN override when enabled).
 */
export function requireOwnership(
  resolveOwnerId: (req: Request) => string | undefined | Promise<string | undefined>,
  options: { allowAdminOverride?: boolean } = { allowAdminOverride: true },
) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const user = req.user;
      if (!user) {
        recordAuthorizationFailureMetric('unauthenticated');
        throw new AuthorizationError('Authentication context required');
      }

      if (options.allowAdminOverride && isAdminRole(user.role)) {
        next();
        return;
      }

      const ownerId = await resolveOwnerId(req);
      if (!ownerId || ownerId !== user.id) {
        recordAuthorizationFailureMetric('ownership_denied', user.role);
        await loggingService.recordSecurityEvent({
          eventType: 'ACCESS_DENIED',
          severity: 'HIGH',
          description: 'Resource ownership check failed',
          actorId: user.id,
          actorRole: user.role,
          metadata: { ownerId: ownerId ?? null },
        });
        await loggingService.recordAudit({
          action: 'ACCESS_DENIED',
          entityType: 'resource',
          entityId: req.originalUrl,
          actorId: user.id,
          actorRole: user.role,
          status: 'failure',
        });
        throw new AuthorizationError('You do not own this resource');
      }

      next();
    } catch (err) {
      next(err);
    }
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
    recordAuthorizationFailureMetric('unauthenticated');
    next(new AuthorizationError('Authentication context required'));
    return;
  }

  if (isAdminRole(user.role)) {
    next();
    return;
  }

  const targetStoreId =
    (typeof req.params.storeId === 'string' && req.params.storeId) ||
    (typeof (req.body as Record<string, unknown> | undefined)?.store_id === 'string' &&
      String((req.body as Record<string, unknown>).store_id)) ||
    undefined;

  if (!targetStoreId || !user.storeIds.includes(targetStoreId)) {
    recordAuthorizationFailureMetric('store_access_denied', user.role);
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

/**
 * Enforces verified TOTP MFA session state for privileged SUPER_ADMIN / ADMIN actions.
 */
export async function requireMfaVerified(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const user = req.user;
  if (!user) {
    recordAuthorizationFailureMetric('unauthenticated');
    next(new AuthorizationError('Authentication context required'));
    return;
  }

  if (!user.mfaVerified) {
    recordAuthorizationFailureMetric('mfa_required', user.role);
    await loggingService.recordSecurityEvent({
      eventType: 'MFA_REQUIRED_DENIED',
      severity: 'HIGH',
      description: 'Privileged action blocked because session has not completed TOTP MFA verification',
      actorId: user.id,
      actorRole: user.role,
    });
    await loggingService.recordAudit({
      action: 'ABAC_DENIED',
      entityType: 'endpoint',
      entityId: req.originalUrl,
      actorId: user.id,
      actorRole: user.role,
      status: 'failure',
      metadata: { reason: 'mfa_verification_required' },
    });
    next(
      new AuthorizationError(
        'TOTP MFA verification is required before performing this action',
        { reason: 'mfa_verification_required' },
        'MFA',
      ),
    );
    return;
  }

  next();
}
