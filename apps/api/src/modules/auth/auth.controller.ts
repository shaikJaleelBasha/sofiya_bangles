import type { Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import {
  AuthenticationError,
  AuthorizationError,
  loggingService,
  ValidationError,
} from '../../logging/index.js';
import { type PublicSignupRole } from './auth.constants.js';
import {
  clearAuthCookies,
  extractRefreshToken,
  setAuthCookies,
} from './auth.cookies.js';
import { authService } from './auth.service.js';
import {
  acceptAdminInvitationSchema,
  adminBootstrapSchema,
  changePasswordSchema,
  createAdminInvitationSchema,
  detectPrivilegeEscalationFields,
  forgotPasswordSchema,
  listUsersQuerySchema,
  loginSchema,
  refreshSchema,
  resetPasswordSchema,
  signupSchema,
  updateProfileSchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
} from './auth.validation.js';

const sessionIdParamSchema = z.object({ sessionId: z.string().uuid() });
const userIdParamSchema = z.object({ userId: z.string().uuid() });

async function rejectPrivilegeEscalationFields(
  req: Request,
  contextDescription: string,
): Promise<void> {
  const forbiddenFields = detectPrivilegeEscalationFields(req.body);
  if (forbiddenFields.length === 0) {
    return;
  }

  await loggingService.recordSecurityEvent({
    eventType: 'PRIVILEGE_ESCALATION_ATTEMPT',
    severity: 'HIGH',
    description: contextDescription,
    actorId: req.user?.id ?? null,
    actorRole: req.user?.role ?? null,
    immediate: true,
    metadata: { forbiddenFields },
  });

  await loggingService.recordAudit({
    action: 'PRIVILEGE_ESCALATION_ATTEMPT',
    entityType: 'user',
    entityId: req.user?.id ?? null,
    actorId: req.user?.id ?? null,
    actorRole: req.user?.role ?? null,
    status: 'failure',
    critical: true,
    metadata: { forbiddenFields },
  });

  throw new AuthorizationError(
    `Modifying protected fields is forbidden: ${forbiddenFields.join(', ')}`,
    { forbiddenFields },
    'AuthController',
  );
}

function buildDeviceLabel(req: Request): string | null {
  const device = req.requestContext?.device;
  if (!device) return null;
  const parts = [device.browser, device.os].filter((p) => p && p !== 'unknown');
  return parts.length > 0 ? parts.join(' on ') : null;
}

function createPublicSignupHandler(role: PublicSignupRole) {
  return async (req: Request, res: Response): Promise<void> => {
    await rejectPrivilegeEscalationFields(
      req,
      `Blocked attempt to inject privileged fields during public ${role} signup`,
    );
    const payload = signupSchema.parse(req.body);
    const result = await authService.signup(role, payload);

    res.status(201).json({
      success: true,
      message: `${role} account created successfully`,
      data: result,
      meta: null,
      error: null,
    });
  };
}

export const signupUserController = createPublicSignupHandler('USER');
export const signupBuyerController = createPublicSignupHandler('BUYER');
export const signupSellerController = createPublicSignupHandler('SELLER');

export async function forbiddenPrivilegedSignupController(
  req: Request,
  _res: Response,
): Promise<void> {
  const attemptedRole = String(req.params.role ?? (req.body as { role?: unknown })?.role ?? 'ADMIN').toUpperCase();
  await loggingService.recordSecurityEvent({
    eventType: 'PRIVILEGE_ESCALATION_ATTEMPT',
    severity: 'CRITICAL',
    description: `Attempted public signup for privileged role "${attemptedRole}"`,
    immediate: true,
    metadata: { attemptedRole },
  });
  await loggingService.recordAudit({
    action: 'PRIVILEGE_ESCALATION_ATTEMPT',
    entityType: 'user',
    status: 'failure',
    critical: true,
    metadata: { attemptedRole },
  });
  throw new AuthorizationError(
    'ADMIN and SUPER_ADMIN accounts cannot be created through public signup endpoints',
    undefined,
    'AuthController',
  );
}

export async function loginController(req: Request, res: Response): Promise<void> {
  const payload = loginSchema.parse(req.body);
  const session = await authService.login({
    email: payload.email,
    password: payload.password,
    ipAddress: req.requestContext?.ip ?? null,
    userAgent: req.requestContext?.device?.raw ?? null,
    deviceLabel: buildDeviceLabel(req),
  });

  let csrfToken: string | undefined;
  if (env.AUTH_USE_COOKIES) {
    csrfToken = setAuthCookies(res, session.accessToken, session.refreshToken);
  }

  res.status(200).json({
    success: true,
    message: 'Login successful',
    data: {
      user: session.user,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      tokenType: session.tokenType,
      expiresIn: session.expiresIn,
      refreshExpiresIn: session.refreshExpiresIn,
      ...(csrfToken ? { csrfToken } : {}),
    },
    meta: { sessionId: session.sessionId },
    error: null,
  });
}

export async function refreshTokenController(req: Request, res: Response): Promise<void> {
  const parsed = req.body && Object.keys(req.body as Record<string, unknown>).length > 0
    ? refreshSchema.parse(req.body)
    : undefined;
  const bodyToken = parsed?.refreshToken ?? parsed?.refresh_token;
  const { token } = extractRefreshToken(req, bodyToken);

  if (!token) {
    throw new AuthenticationError('Refresh token is required', undefined, 'AuthController');
  }

  const session = await authService.refreshTokens(token);

  let csrfToken: string | undefined;
  if (env.AUTH_USE_COOKIES) {
    csrfToken = setAuthCookies(res, session.accessToken, session.refreshToken);
  }

  res.status(200).json({
    success: true,
    message: 'Tokens refreshed successfully',
    data: {
      user: session.user,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      tokenType: session.tokenType,
      expiresIn: session.expiresIn,
      refreshExpiresIn: session.refreshExpiresIn,
      ...(csrfToken ? { csrfToken } : {}),
    },
    meta: { sessionId: session.sessionId },
    error: null,
  });
}

export async function logoutController(req: Request, res: Response): Promise<void> {
  await authService.logout(req.user!.id, req.user!.role, req.user!.sessionId);
  if (env.AUTH_USE_COOKIES) {
    clearAuthCookies(res);
  }
  res.status(200).json({
    success: true,
    message: 'Logged out successfully',
    data: { loggedOut: true },
    meta: null,
    error: null,
  });
}

export async function logoutAllController(req: Request, res: Response): Promise<void> {
  const result = await authService.logoutAll(req.user!.id, req.user!.role);
  if (env.AUTH_USE_COOKIES) {
    clearAuthCookies(res);
  }
  res.status(200).json({
    success: true,
    message: 'Logged out from all active sessions',
    data: result,
    meta: null,
    error: null,
  });
}

export async function meController(req: Request, res: Response): Promise<void> {
  const user = req.user!;
  const profile = await authService.getProfile(user.id).catch(() => null);

  res.status(200).json({
    success: true,
    data: {
      id: user.id,
      role: user.role,
      permissions: user.permissions ?? [],
      sessionId: user.sessionId ?? null,
      storeIds: user.storeIds,
      ...(profile ? { user: profile } : {}),
    },
    meta: null,
    error: null,
  });
}

export async function updateMeController(req: Request, res: Response): Promise<void> {
  await rejectPrivilegeEscalationFields(
    req,
    'Blocked attempt to modify protected role/account fields via profile update',
  );
  const payload = updateProfileSchema.parse(req.body);
  const updated = await authService.updateProfile(req.user!.id, req.user!.role, payload);

  res.status(200).json({
    success: true,
    message: 'Profile updated successfully',
    data: { user: updated },
    meta: null,
    error: null,
  });
}

export async function listSessionsController(req: Request, res: Response): Promise<void> {
  const sessions = await authService.listSessions(req.user!.id, req.user!.sessionId);
  res.status(200).json({
    success: true,
    data: { sessions },
    meta: { total: sessions.length },
    error: null,
  });
}

export async function revokeSessionController(req: Request, res: Response): Promise<void> {
  const { sessionId } = sessionIdParamSchema.parse(req.params);
  await authService.revokeOwnedSession(req.user!.id, req.user!.role, sessionId);
  res.status(200).json({
    success: true,
    message: 'Session revoked successfully',
    data: { sessionId, revoked: true },
    meta: null,
    error: null,
  });
}

export async function changePasswordController(req: Request, res: Response): Promise<void> {
  const payload = changePasswordSchema.parse(req.body);
  await authService.changePassword(req.user!.id, req.user!.role, payload);
  if (env.AUTH_USE_COOKIES) {
    clearAuthCookies(res);
  }
  res.status(200).json({
    success: true,
    message: 'Password changed successfully. All active sessions have been revoked.',
    data: { passwordChanged: true },
    meta: null,
    error: null,
  });
}

export async function forgotPasswordController(req: Request, res: Response): Promise<void> {
  const payload = forgotPasswordSchema.parse(req.body);
  const result = await authService.forgotPassword(payload.email);

  // Always return identical non-enumerating message whether or not email exists
  res.status(200).json({
    success: true,
    message: 'If an account matches that email address, password reset instructions have been issued.',
    data: result.resetToken ? { resetToken: result.resetToken } : null,
    meta: null,
    error: null,
  });
}

export async function resetPasswordController(req: Request, res: Response): Promise<void> {
  const payload = resetPasswordSchema.parse(req.body);
  await authService.resetPassword(payload);
  res.status(200).json({
    success: true,
    message: 'Password has been reset successfully. Please log in with your new password.',
    data: { passwordReset: true },
    meta: null,
    error: null,
  });
}

export async function bootstrapSuperAdminController(req: Request, res: Response): Promise<void> {
  const secretHeader = req.headers['x-bootstrap-secret'];
  const providedSecret = typeof secretHeader === 'string' ? secretHeader.trim() : undefined;
  const payload = adminBootstrapSchema.parse(req.body);
  const result = await authService.bootstrapSuperAdmin(providedSecret, payload);

  res.status(201).json({
    success: true,
    message: 'SUPER_ADMIN account bootstrapped successfully',
    data: result,
    meta: null,
    error: null,
  });
}

export async function createAdminInvitationController(req: Request, res: Response): Promise<void> {
  const payload = createAdminInvitationSchema.parse(req.body);
  const invitation = await authService.createAdminInvitation(
    req.user!.id,
    req.user!.role,
    payload,
  );

  res.status(201).json({
    success: true,
    message: 'Administrator invitation created successfully',
    data: invitation,
    meta: null,
    error: null,
  });
}

export async function acceptAdminInvitationController(req: Request, res: Response): Promise<void> {
  const payload = acceptAdminInvitationSchema.parse(req.body);
  const result = await authService.acceptAdminInvitation(payload);

  res.status(201).json({
    success: true,
    message: 'Administrator account provisioned successfully',
    data: result,
    meta: null,
    error: null,
  });
}

export async function listUsersController(req: Request, res: Response): Promise<void> {
  const filters = listUsersQuerySchema.parse(req.query);
  const result = await authService.listUsers(filters);
  res.status(200).json({
    success: true,
    data: result.items,
    meta: { page: result.page, pageSize: result.pageSize, total: result.total },
    error: null,
  });
}

export async function updateUserRoleController(req: Request, res: Response): Promise<void> {
  const { userId } = userIdParamSchema.parse(req.params);
  const { role } = updateUserRoleSchema.parse(req.body);
  const updated = await authService.updateUserRole(req.user!.id, req.user!.role, userId, role);
  res.status(200).json({
    success: true,
    message: 'User role updated successfully. Existing sessions were revoked.',
    data: { user: updated },
    meta: null,
    error: null,
  });
}

export async function updateUserStatusController(req: Request, res: Response): Promise<void> {
  const { userId } = userIdParamSchema.parse(req.params);
  const { accountStatus } = updateUserStatusSchema.parse(req.body);
  const updated = await authService.updateUserAccountStatus(
    req.user!.id,
    req.user!.role,
    userId,
    accountStatus,
  );
  res.status(200).json({
    success: true,
    message: 'User account status updated successfully',
    data: { user: updated },
    meta: null,
    error: null,
  });
}

export async function unknownSignupRoleController(req: Request, _res: Response): Promise<void> {
  const roleParam = String(req.params.role ?? '').trim().toUpperCase();
  if (roleParam === 'ADMIN' || roleParam === 'SUPER_ADMIN' || roleParam === 'SUPERADMIN') {
    await forbiddenPrivilegedSignupController(req, _res);
    return;
  }
  throw new ValidationError(
    `Invalid signup role "${roleParam}". Allowed public signup roles: USER, BUYER, SELLER.`,
    undefined,
    'AuthController',
  );
}
