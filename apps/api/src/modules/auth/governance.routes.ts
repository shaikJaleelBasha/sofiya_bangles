import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/authMiddleware.js';
import { requireMfaVerified, requireRole } from '../../middleware/rbacMiddleware.js';
import { ACCOUNT_STATUSES } from './auth.constants.js';
import { loginRateLimiter, signupRateLimiter } from './auth.rateLimit.js';
import { passwordPolicySchema } from './auth.validation.js';
import { governanceService } from './governance.service.js';

const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(40, 'Username must not exceed 40 characters')
  .regex(/^[a-zA-Z0-9._-]+$/, 'Username may only contain letters, numbers, dot, underscore, and hyphen')
  .transform((v) => v.toLowerCase());

const bootstrapSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    username: usernameSchema,
    email: z.string().trim().email().transform((v) => v.toLowerCase()),
    phoneNumber: z.string().trim().regex(/^\+[1-9][0-9]{7,14}$/).optional(),
    password: passwordPolicySchema,
  })
  .strict();

const inviteAdminSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    email: z.string().trim().email().transform((v) => v.toLowerCase()),
    storeName: z.string().trim().min(2).max(150).optional(),
  })
  .strict();

const completeOnboardingSchema = z
  .object({
    token: z.string().min(20).max(256),
    username: usernameSchema,
    password: passwordPolicySchema,
    phoneNumber: z.string().trim().regex(/^\+[1-9][0-9]{7,14}$/).optional(),
  })
  .strict();

const totpCodeSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, '6-digit TOTP code required') }).strict();

const disableTotpSchema = z
  .object({
    password: z.string().min(1).max(128),
    code: z.string().trim().regex(/^\d{6}$/),
  })
  .strict();

const loginV2Schema = z
  .object({
    identifier: z.string().trim().min(3).max(254),
    password: z.string().min(1).max(128),
  })
  .strict();

const verifyLoginTotpSchema = z
  .object({
    challengeToken: z.string().min(20).max(256),
    code: z.string().trim().regex(/^\d{6}$/).optional(),
    recoveryCode: z.string().trim().min(8).max(20).optional(),
  })
  .strict()
  .refine((v) => Boolean(v.code || v.recoveryCode), {
    message: 'Either a 6-digit TOTP code or a recoveryCode is required',
  });

const adminStatusSchema = z.object({ accountStatus: z.enum(ACCOUNT_STATUSES) }).strict();
const adminIdParamSchema = z.object({ adminId: z.string().uuid() });

export const governanceAuthRouter: Router = Router();

// Single SUPER_ADMIN bootstrap (starts in PENDING_TOTP)
governanceAuthRouter.post('/super-admin/bootstrap', signupRateLimiter, async (req: Request, res: Response) => {
  const secret = typeof req.headers['x-bootstrap-secret'] === 'string'
    ? req.headers['x-bootstrap-secret'].trim()
    : undefined;
  const payload = bootstrapSchema.parse(req.body);
  const session = await governanceService.bootstrapSingleSuperAdmin(secret, payload);
  res.status(201).json({
    success: true,
    message: 'SUPER_ADMIN created. Please complete TOTP setup to activate privileged access.',
    data: session,
    meta: null,
    error: null,
  });
});

// SUPER_ADMIN Magic-Link onboarding for ADMIN accounts (requires MFA verified!)
governanceAuthRouter.post(
  '/super-admin/admins/invite',
  requireAuth,
  requireRole('SUPER_ADMIN'),
  requireMfaVerified,
  async (req: Request, res: Response) => {
    const payload = inviteAdminSchema.parse(req.body);
    const result = await governanceService.inviteAdminWithMagicLink(req.user!, payload);
    res.status(201).json({
      success: true,
      message: 'Admin onboarding magic link created successfully',
      data: result,
      meta: null,
      error: null,
    });
  },
);

governanceAuthRouter.get(
  '/super-admin/admins',
  requireAuth,
  requireRole('SUPER_ADMIN'),
  requireMfaVerified,
  async (req: Request, res: Response) => {
    const admins = await governanceService.listAdmins(req.user!);
    res.status(200).json({ success: true, data: { admins }, meta: { total: admins.length }, error: null });
  },
);

governanceAuthRouter.patch(
  '/super-admin/admins/:adminId/status',
  requireAuth,
  requireRole('SUPER_ADMIN'),
  requireMfaVerified,
  async (req: Request, res: Response) => {
    const { adminId } = adminIdParamSchema.parse(req.params);
    const { accountStatus } = adminStatusSchema.parse(req.body);
    const updated = await governanceService.updateAdminStatus(req.user!, adminId, accountStatus);
    res.status(200).json({ success: true, data: { admin: updated }, meta: null, error: null });
  },
);

// Passwordless ADMIN Magic-Link verification & credentials page submission
governanceAuthRouter.get('/admin/onboarding/verify', async (req: Request, res: Response) => {
  const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  const data = await governanceService.verifyAdminMagicLink(token);
  res.status(200).json({ success: true, data, meta: null, error: null });
});

governanceAuthRouter.post('/admin/onboarding/complete', signupRateLimiter, async (req: Request, res: Response) => {
  const payload = completeOnboardingSchema.parse(req.body);
  const session = await governanceService.completeAdminOnboarding(payload);
  res.status(200).json({
    success: true,
    message: 'Credentials saved. Please complete TOTP setup to unlock store/product management.',
    data: session,
    meta: null,
    error: null,
  });
});

// TOTP MFA setup, verification & disable (SUPER_ADMIN & ADMIN)
governanceAuthRouter.post(
  '/totp/setup',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ADMIN'),
  async (req: Request, res: Response) => {
    const result = await governanceService.setupTotp(req.user!);
    res.status(200).json({
      success: true,
      message: 'Scan the otpauthUri in your authenticator app and confirm with /totp/verify-setup.',
      data: result,
      meta: null,
      error: null,
    });
  },
);

governanceAuthRouter.post(
  '/totp/verify-setup',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ADMIN'),
  async (req: Request, res: Response) => {
    const { code } = totpCodeSchema.parse(req.body);
    const result = await governanceService.verifyTotpSetup(req.user!, code);
    res.status(200).json({
      success: true,
      message: 'TOTP MFA enabled and session verified.',
      data: result,
      meta: null,
      error: null,
    });
  },
);

governanceAuthRouter.post(
  '/totp/disable',
  requireAuth,
  requireRole('SUPER_ADMIN', 'ADMIN'),
  requireMfaVerified,
  async (req: Request, res: Response) => {
    const payload = disableTotpSchema.parse(req.body);
    const result = await governanceService.disableTotp(req.user!, payload);
    res.status(200).json({ success: true, data: result, meta: null, error: null });
  },
);

// 2-step MFA login endpoints (supports username OR email!)
governanceAuthRouter.post('/login/mfa', loginRateLimiter, async (req: Request, res: Response) => {
  const payload = loginV2Schema.parse(req.body);
  const result = await governanceService.loginWithIdentifier(payload, {
    ipAddress: req.requestContext?.ip ?? null,
    userAgent: req.requestContext?.device?.raw ?? null,
    deviceLabel: req.requestContext?.device?.browser ?? null,
  });
  res.status(200).json({
    success: true,
    message: result.mfaRequired ? 'TOTP verification required' : 'Login successful',
    data: result,
    meta: null,
    error: null,
  });
});

governanceAuthRouter.post('/login/totp', loginRateLimiter, async (req: Request, res: Response) => {
  const payload = verifyLoginTotpSchema.parse(req.body);
  const session = await governanceService.verifyLoginTotp(payload, {
    ipAddress: req.requestContext?.ip ?? null,
    userAgent: req.requestContext?.device?.raw ?? null,
    deviceLabel: req.requestContext?.device?.browser ?? null,
  });
  res.status(200).json({
    success: true,
    message: 'MFA login successful',
    data: session,
    meta: { sessionId: session.sessionId },
    error: null,
  });
});
