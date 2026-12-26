import type { NextFunction, Request, Response } from 'express';
import {
  AuthenticationError,
  AuthorizationError,
  loggingService,
  updateRequestContext,
  type UserRole,
} from '../logging/index.js';
import {
  getPermissionsForRole,
  type AuthPermission,
} from '../modules/auth/auth.constants.js';
import {
  extractBearerOrCookieToken,
  verifyCsrfForCookieAuth,
} from '../modules/auth/auth.cookies.js';
import { authService } from '../modules/auth/auth.service.js';
import { getGovernanceRepository } from '../modules/auth/governance.repository.js';
import { recordAuthTokenValidationFailureMetric } from '../modules/auth/auth.telemetry.js';

export interface AuthenticatedUser {
  id: string;
  role: UserRole | string;
  permissions?: AuthPermission[];
  sessionId?: string;
  mfaVerified?: boolean;
  onboardingStatus?: string;
  storeIds: string[];
  email?: string;
  fullName?: string;
}

export type TokenVerifier = (token: string) => Promise<AuthenticatedUser | null>;

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      authSource?: 'header' | 'cookie';
    }
  }
}

/**
 * Default verifier uses SHA-256 hashed opaque access tokens persisted in PostgreSQL.
 * Never uses JWT decoding, JWT signature checks, or Supabase Auth JWT sessions.
 */
const defaultTokenVerifier: TokenVerifier = async (token: string) => {
  const ctx = await authService.validateAccessToken(token);
  if (!ctx) {
    return null;
  }

  let mfaVerified = false;
  let onboardingStatus: string | undefined;
  try {
    mfaVerified = await getGovernanceRepository().isSessionMfaVerified(ctx.session.id);
    const govUser = await getGovernanceRepository().findUserById(ctx.user.id);
    onboardingStatus = govUser?.onboardingStatus;
  } catch {
    // Graceful fallback if governance tables aren't present in a lightweight mock test
  }

  return {
    id: ctx.user.id,
    role: ctx.user.role,
    permissions: ctx.permissions,
    sessionId: ctx.session.id,
    mfaVerified,
    onboardingStatus,
    storeIds: ctx.storeIds,
    email: ctx.user.email,
    fullName: ctx.user.fullName,
  };
};

let activeTokenVerifier: TokenVerifier = defaultTokenVerifier;

/**
 * Allows automated tests to plug in a deterministic token verifier while keeping
 * production wired strictly to PostgreSQL opaque token verification.
 */
export function setTokenVerifier(verifier: TokenVerifier | null): void {
  activeTokenVerifier = verifier ?? defaultTokenVerifier;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const { token, source, malformedHeader } = extractBearerOrCookieToken(req);

  if (malformedHeader || !token || !source) {
    recordAuthTokenValidationFailureMetric(malformedHeader ? 'malformed_header' : 'missing_token');
    await loggingService.recordSecurityEvent({
      eventType: 'UNAUTHORIZED_ACCESS',
      severity: 'MEDIUM',
      description: malformedHeader
        ? 'Malformed Bearer Authorization header'
        : 'Missing opaque access token',
    });
    await loggingService.recordAudit({
      action: 'UNAUTHORIZED_ACCESS',
      entityType: 'auth_session',
      status: 'failure',
      metadata: { reason: malformedHeader ? 'malformed_bearer_header' : 'missing_token' },
    });
    next(new AuthenticationError('Missing or invalid Bearer token'));
    return;
  }

  // Enforce CSRF protection on cookie-authenticated state-changing requests
  if (source === 'cookie' && !verifyCsrfForCookieAuth(req)) {
    recordAuthTokenValidationFailureMetric('csrf_failed');
    await loggingService.recordSecurityEvent({
      eventType: 'CSRF_VALIDATION_FAILED',
      severity: 'HIGH',
      description: 'Cookie-authenticated state-changing request failed CSRF check',
      immediate: true,
    });
    next(new AuthorizationError('CSRF token validation failed', undefined, 'CSRF'));
    return;
  }

  try {
    const user = await activeTokenVerifier(token);
    if (!user) {
      await loggingService.recordSecurityEvent({
        eventType: 'UNAUTHORIZED_ACCESS',
        severity: 'MEDIUM',
        description: 'Invalid, expired, or revoked opaque access token',
      });
      await loggingService.recordAudit({
        action: 'UNAUTHORIZED_ACCESS',
        entityType: 'auth_session',
        status: 'failure',
        metadata: { reason: 'invalid_token' },
      });
      next(new AuthenticationError('Invalid or expired access token'));
      return;
    }

    // Ensure permissions are always resolved even if a custom test verifier omits them
    if (!user.permissions || user.permissions.length === 0) {
      user.permissions = [...getPermissionsForRole(user.role)];
    }

    req.user = user;
    req.authSource = source;
    updateRequestContext({
      userId: user.id,
      userRole: user.role,
    });
    next();
  } catch (err) {
    next(err);
  }
}
