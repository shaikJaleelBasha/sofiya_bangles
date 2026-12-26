export const AUTH_ROLES = ['USER', 'BUYER', 'SELLER', 'ADMIN', 'SUPER_ADMIN'] as const;
export type AuthRole = (typeof AUTH_ROLES)[number];

export const PUBLIC_SIGNUP_ROLES = ['USER', 'BUYER', 'SELLER'] as const;
export type PublicSignupRole = (typeof PUBLIC_SIGNUP_ROLES)[number];

export const PRIVILEGED_ROLES = ['ADMIN', 'SUPER_ADMIN'] as const;
export type PrivilegedRole = (typeof PRIVILEGED_ROLES)[number];

export const ACCOUNT_STATUSES = [
  'ACTIVE',
  'SUSPENDED',
  'LOCKED',
  'PENDING_VERIFICATION',
  'DEACTIVATED',
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const SESSION_STATUSES = ['ACTIVE', 'REVOKED', 'EXPIRED', 'COMPROMISED'] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const ROLE_HIERARCHY: Readonly<Record<AuthRole, number>> = {
  USER: 10,
  BUYER: 20,
  SELLER: 30,
  ADMIN: 40,
  SUPER_ADMIN: 50,
};

export const ONBOARDING_STATUSES = [
  'PENDING_CREDENTIALS',
  'PENDING_TOTP',
  'COMPLETED',
] as const;
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number];

export const CORE_THREE_ROLES = ['SUPER_ADMIN', 'ADMIN', 'USER'] as const;
export type CoreRole = (typeof CORE_THREE_ROLES)[number];

export const AUTH_PERMISSIONS = [
  'profile:read:own',
  'profile:update:own',
  'account:manage:own',
  'products:browse',
  'products:read:public',
  'cart:manage:own',
  'orders:create:own',
  'orders:read:own',
  'products:create:own',
  'products:update:own',
  'products:delete:own',
  'products:manage:own',
  'stores:create:own',
  'stores:manage:own',
  'inventory:manage:own',
  'orders:read:seller',
  'sales:manage:own',
  'totp:manage:own',
  'users:manage',
  'buyers:manage',
  'sellers:manage',
  'products:manage:all',
  'inventory:manage:all',
  'orders:read:all',
  'sales:manage:all',
  'platform:operate',
  'admin:dashboard:view',
  'logs:read',
  'audit:read:all',
  'admin:invite',
  'admins:onboard',
  'admins:manage',
  'roles:manage',
  'system:configure',
  'super_admin:invite',
  'users:delete',
] as const;

export type AuthPermission = (typeof AUTH_PERMISSIONS)[number];

/**
 * Least-privilege permission mapping mirroring `public.role_permissions` in PostgreSQL.
 */
export const ROLE_PERMISSIONS_MAP: Readonly<Record<AuthRole, readonly AuthPermission[]>> = {
  USER: ['profile:read:own', 'profile:update:own', 'account:manage:own', 'products:read:public'],
  BUYER: [
    'profile:read:own',
    'profile:update:own',
    'account:manage:own',
    'products:browse',
    'products:read:public',
    'cart:manage:own',
    'orders:create:own',
    'orders:read:own',
  ],
  SELLER: [
    'profile:read:own',
    'profile:update:own',
    'account:manage:own',
    'products:browse',
    'products:read:public',
    'products:create:own',
    'products:update:own',
    'products:delete:own',
    'products:manage:own',
    'stores:create:own',
    'stores:manage:own',
    'inventory:manage:own',
    'orders:read:seller',
    'sales:manage:own',
  ],
  ADMIN: [
    'profile:read:own',
    'profile:update:own',
    'account:manage:own',
    'users:manage',
    'buyers:manage',
    'sellers:manage',
    'products:browse',
    'products:read:public',
    'products:create:own',
    'products:update:own',
    'products:delete:own',
    'products:manage:own',
    'stores:create:own',
    'stores:manage:own',
    'totp:manage:own',
    'products:manage:all',
    'inventory:manage:all',
    'orders:read:all',
    'sales:manage:all',
    'platform:operate',
    'admin:dashboard:view',
    'logs:read',
    'admin:invite',
  ],
  SUPER_ADMIN: [
    'profile:read:own',
    'profile:update:own',
    'account:manage:own',
    'users:manage',
    'buyers:manage',
    'sellers:manage',
    'products:browse',
    'products:read:public',
    'products:create:own',
    'products:update:own',
    'products:delete:own',
    'products:manage:own',
    'stores:create:own',
    'stores:manage:own',
    'totp:manage:own',
    'products:manage:all',
    'inventory:manage:all',
    'orders:read:all',
    'sales:manage:all',
    'platform:operate',
    'admin:dashboard:view',
    'logs:read',
    'audit:read:all',
    'admin:invite',
    'admins:onboard',
    'admins:manage',
    'roles:manage',
    'system:configure',
    'super_admin:invite',
    'users:delete',
  ],
};

/**
 * Legacy lowercase role aliases kept for compatibility with existing routes/tests.
 */
const LEGACY_ROLE_MAP: Readonly<Record<string, AuthRole>> = {
  user: 'USER',
  buyer: 'BUYER',
  customer: 'BUYER',
  seller: 'SELLER',
  admin: 'ADMIN',
  super_admin: 'SUPER_ADMIN',
};

export function normalizeRole(role: string | undefined | null): AuthRole | null {
  if (!role) return null;
  const trimmed = role.trim();
  const upper = trimmed.toUpperCase();
  if ((AUTH_ROLES as readonly string[]).includes(upper)) {
    return upper as AuthRole;
  }
  return LEGACY_ROLE_MAP[trimmed.toLowerCase()] ?? null;
}

export function isAdminRole(role: string | undefined | null): boolean {
  const normalized = normalizeRole(role);
  return normalized === 'ADMIN' || normalized === 'SUPER_ADMIN';
}

export function isSuperAdminRole(role: string | undefined | null): boolean {
  return normalizeRole(role) === 'SUPER_ADMIN';
}

export function isPublicSignupRole(role: string): role is PublicSignupRole {
  return (PUBLIC_SIGNUP_ROLES as readonly string[]).includes(role.toUpperCase());
}

export function getPermissionsForRole(role: string | undefined | null): readonly AuthPermission[] {
  const normalized = normalizeRole(role);
  if (!normalized) return [];
  return ROLE_PERMISSIONS_MAP[normalized];
}

export const OPAQUE_TOKEN_BYTES = 32; // 256 bits of CSPRNG entropy
export const ACCESS_TOKEN_PREFIX = 'sb_at_';
export const REFRESH_TOKEN_PREFIX = 'sb_rt_';
export const RESET_TOKEN_PREFIX = 'sb_pr_';
export const INVITE_TOKEN_PREFIX = 'sb_ai_';
export const MAGIC_LINK_TOKEN_PREFIX = 'sb_ml_';
export const MFA_CHALLENGE_TOKEN_PREFIX = 'sb_mc_';

export const AUTH_COOKIE_NAMES = {
  accessToken: 'sb_access_token',
  refreshToken: 'sb_refresh_token',
  csrfToken: 'sb_csrf_token',
} as const;
