import { z } from 'zod';
import { ACCOUNT_STATUSES, AUTH_ROLES } from './auth.constants.js';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizePhoneNumber(phone: string): string {
  return phone.replace(/[\s\-()]/g, '').trim();
}

const E164_PHONE_REGEX = /^\+[1-9][0-9]{7,14}$/;

const emailSchema = z
  .string()
  .trim()
  .min(5, 'Email is required')
  .max(254, 'Email is too long')
  .email('Invalid email address')
  .transform(normalizeEmail);

const phoneNumberSchema = z
  .string()
  .trim()
  .transform(normalizePhoneNumber)
  .refine((val) => E164_PHONE_REGEX.test(val), {
    message: 'Phone number must be a valid E.164 international number (e.g., +919876543210)',
  });

const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Full name must be at least 2 characters')
  .max(150, 'Full name must not exceed 150 characters');

export const passwordPolicySchema = z
  .string()
  .min(10, 'Password must be at least 10 characters long')
  .max(128, 'Password must not exceed 128 characters')
  .refine((val) => /[a-z]/.test(val), {
    message: 'Password must contain at least one lowercase letter',
  })
  .refine((val) => /[A-Z]/.test(val), {
    message: 'Password must contain at least one uppercase letter',
  })
  .refine((val) => /[0-9]/.test(val), {
    message: 'Password must contain at least one digit',
  });

// `.strict()` rejects unknown fields such as injected `role`, `accountStatus`, `emailVerified`, etc.
export const signupSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    phoneNumber: phoneNumberSchema,
    password: passwordPolicySchema,
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required').max(128),
  })
  .strict();

export const refreshSchema = z
  .object({
    refreshToken: z.string().min(20, 'Valid refresh token is required').max(256).optional(),
    refresh_token: z.string().min(20, 'Valid refresh token is required').max(256).optional(),
  })
  .strict()
  .refine((val) => Boolean(val.refreshToken || val.refresh_token), {
    message: 'refreshToken is required',
  });

export const updateProfileSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    phoneNumber: phoneNumberSchema.optional(),
  })
  .strict()
  .refine((val) => val.fullName !== undefined || val.phoneNumber !== undefined, {
    message: 'At least one updatable field (fullName or phoneNumber) is required',
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(128),
    newPassword: passwordPolicySchema,
  })
  .strict()
  .refine((val) => val.currentPassword !== val.newPassword, {
    message: 'New password must be different from current password',
  });

export const forgotPasswordSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().min(20, 'Valid reset token is required').max(256),
    newPassword: passwordPolicySchema,
  })
  .strict();

export const createAdminInvitationSchema = z
  .object({
    email: emailSchema,
    role: z.enum(['ADMIN', 'SUPER_ADMIN']),
  })
  .strict();

export const acceptAdminInvitationSchema = z
  .object({
    inviteToken: z.string().min(20, 'Valid invitation token is required').max(256),
    fullName: fullNameSchema,
    phoneNumber: phoneNumberSchema,
    password: passwordPolicySchema,
  })
  .strict();

export const adminBootstrapSchema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    phoneNumber: phoneNumberSchema,
    password: passwordPolicySchema,
  })
  .strict();

export const updateUserRoleSchema = z
  .object({
    role: z.enum(AUTH_ROLES),
  })
  .strict();

export const updateUserStatusSchema = z
  .object({
    accountStatus: z.enum(ACCOUNT_STATUSES),
  })
  .strict();

export const listUsersQuerySchema = z.object({
  role: z.enum(AUTH_ROLES).optional(),
  accountStatus: z.enum(ACCOUNT_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export const uuidParamSchema = z.object({
  sessionId: z.string().uuid().optional(),
  userId: z.string().uuid().optional(),
});

export function detectPrivilegeEscalationFields(body: unknown): string[] {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return [];
  }
  const forbidden = [
    'role',
    'roleId',
    'role_id',
    'permissions',
    'accountStatus',
    'account_status',
    'emailVerified',
    'email_verified',
    'phoneVerified',
    'phone_verified',
    'passwordHash',
    'password_hash',
    'isAdmin',
    'isSuperAdmin',
  ];
  return forbidden.filter((key) => key in (body as Record<string, unknown>));
}
