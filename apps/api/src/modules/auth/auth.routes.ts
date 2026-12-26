import { Router } from 'express';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requirePermission, requireRole } from '../../middleware/rbacMiddleware.js';
import {
  acceptAdminInvitationController,
  bootstrapSuperAdminController,
  changePasswordController,
  createAdminInvitationController,
  forbiddenPrivilegedSignupController,
  forgotPasswordController,
  listSessionsController,
  listUsersController,
  loginController,
  logoutAllController,
  logoutController,
  meController,
  refreshTokenController,
  resetPasswordController,
  revokeSessionController,
  signupBuyerController,
  signupSellerController,
  signupUserController,
  unknownSignupRoleController,
  updateMeController,
  updateUserRoleController,
  updateUserStatusController,
} from './auth.controller.js';
import {
  loginRateLimiter,
  passwordResetRateLimiter,
  refreshRateLimiter,
  signupRateLimiter,
} from './auth.rateLimit.js';

export const authRouter: Router = Router();

// Public role-based signup endpoints (USER, BUYER, SELLER only)
authRouter.post('/signup/user', signupRateLimiter, signupUserController);
authRouter.post('/signup/buyer', signupRateLimiter, signupBuyerController);
authRouter.post('/signup/seller', signupRateLimiter, signupSellerController);
// Explicitly block privileged role self-assignment via public signup routes
authRouter.post('/signup/admin', signupRateLimiter, forbiddenPrivilegedSignupController);
authRouter.post('/signup/super_admin', signupRateLimiter, forbiddenPrivilegedSignupController);
authRouter.post('/signup/super-admin', signupRateLimiter, forbiddenPrivilegedSignupController);
authRouter.post('/signup/:role', signupRateLimiter, unknownSignupRoleController);

// Authentication & opaque token lifecycle
authRouter.post('/login', loginRateLimiter, loginController);
authRouter.post('/refresh', refreshRateLimiter, refreshTokenController);
authRouter.post('/forgot-password', passwordResetRateLimiter, forgotPasswordController);
authRouter.post('/reset-password', passwordResetRateLimiter, resetPasswordController);

// Protected authenticated account & session endpoints
authRouter.post('/logout', requireAuth, logoutController);
authRouter.post('/logout-all', requireAuth, logoutAllController);
authRouter.get('/me', requireAuth, meController);
authRouter.patch('/me', requireAuth, requirePermission('profile:update:own'), updateMeController);
authRouter.get('/sessions', requireAuth, requirePermission('account:manage:own'), listSessionsController);
authRouter.delete('/sessions/:sessionId', requireAuth, requirePermission('account:manage:own'), revokeSessionController);
authRouter.post('/change-password', requireAuth, requirePermission('account:manage:own'), changePasswordController);

// Secure administrative provisioning & RBAC management
authRouter.post('/admin/bootstrap', signupRateLimiter, bootstrapSuperAdminController);
authRouter.post('/admin/invitations/accept', signupRateLimiter, acceptAdminInvitationController);
authRouter.post(
  '/admin/invitations',
  requireAuth,
  requireRole('ADMIN', 'SUPER_ADMIN'),
  requirePermission('admin:invite'),
  createAdminInvitationController,
);
authRouter.get(
  '/admin/users',
  requireAuth,
  requireRole('ADMIN', 'SUPER_ADMIN'),
  requirePermission('users:manage'),
  listUsersController,
);
authRouter.patch(
  '/admin/users/:userId/role',
  requireAuth,
  requireRole('SUPER_ADMIN'),
  requirePermission('roles:manage'),
  updateUserRoleController,
);
authRouter.patch(
  '/admin/users/:userId/status',
  requireAuth,
  requireRole('ADMIN', 'SUPER_ADMIN'),
  requirePermission('users:manage'),
  updateUserStatusController,
);
