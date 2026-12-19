import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdminClient } from '../config/supabase.js';
import {
  AuthenticationError,
  loggingService,
  updateRequestContext,
  type UserRole,
} from '../logging/index.js';

export interface AuthenticatedUser {
  id: string;
  role: UserRole | string;
  storeIds: string[];
}

export type TokenVerifier = (token: string) => Promise<AuthenticatedUser | null>;

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

const defaultTokenVerifier: TokenVerifier = async (token: string) => {
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    return null;
  }

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return null;
  }

  const userId = data.user.id;
  const appMetaRole =
    typeof data.user.app_metadata?.role === 'string'
      ? data.user.app_metadata.role
      : undefined;

  let role: string = appMetaRole ?? 'customer';
  const storeIds: string[] = [];

  const { data: roleRow } = await supabase
    .from('user_roles')
    .select('role')
    .eq('user_id', userId)
    .maybeSingle();

  if (roleRow?.role && typeof roleRow.role === 'string') {
    role = roleRow.role;
  }

  if (role === 'seller') {
    const { data: sellerRow } = await supabase
      .from('sellers')
      .select('id, seller_stores(store_id)')
      .eq('profile_id', userId)
      .eq('status', 'active')
      .maybeSingle();

    const stores = (sellerRow as { seller_stores?: Array<{ store_id: string }> } | null)?.seller_stores;
    if (Array.isArray(stores)) {
      for (const s of stores) {
        if (s.store_id) storeIds.push(s.store_id);
      }
    }
  }

  return { id: userId, role, storeIds };
};

let activeTokenVerifier: TokenVerifier = defaultTokenVerifier;

export function setTokenVerifier(verifier: TokenVerifier | null): void {
  activeTokenVerifier = verifier ?? defaultTokenVerifier;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    await loggingService.recordSecurityEvent({
      eventType: 'UNAUTHORIZED_ACCESS',
      severity: 'MEDIUM',
      description: 'Missing or malformed Bearer Authorization header',
    });
    await loggingService.recordAudit({
      action: 'UNAUTHORIZED_ACCESS',
      entityType: 'auth_session',
      status: 'failure',
      metadata: { reason: 'missing_bearer_token' },
    });
    next(new AuthenticationError('Missing or invalid Bearer token'));
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    await loggingService.recordSecurityEvent({
      eventType: 'UNAUTHORIZED_ACCESS',
      severity: 'MEDIUM',
      description: 'Empty Bearer token supplied',
    });
    next(new AuthenticationError('Empty Bearer token'));
    return;
  }

  try {
    const user = await activeTokenVerifier(token);
    if (!user) {
      await loggingService.recordSecurityEvent({
        eventType: 'UNAUTHORIZED_ACCESS',
        severity: 'MEDIUM',
        description: 'Invalid or expired access token',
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

    req.user = user;
    updateRequestContext({
      userId: user.id,
      userRole: user.role,
    });
    next();
  } catch (err) {
    next(err);
  }
}
