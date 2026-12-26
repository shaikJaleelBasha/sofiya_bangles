import type {
  AccountStatus,
  AuthPermission,
  AuthRole,
  PrivilegedRole,
  SessionStatus,
} from './auth.constants.js';

export interface UserEntity {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  passwordHash: string;
  roleId: string;
  role: AuthRole;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  phoneVerified: boolean;
  phoneVerifiedAt: string | null;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  passwordChangedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface SafeUserDTO {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  role: AuthRole;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  phoneVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserSessionEntity {
  id: string;
  userId: string;
  sessionStatus: SessionStatus;
  ipAddress: string | null;
  userAgent: string | null;
  deviceLabel: string | null;
  createdAt: string;
  lastActivityAt: string;
  expiresAt: string;
  revokedAt: string | null;
  revocationReason: string | null;
}

export interface SafeSessionDTO {
  id: string;
  sessionStatus: SessionStatus;
  ipAddress: string | null;
  deviceLabel: string | null;
  createdAt: string;
  lastActivityAt: string;
  expiresAt: string;
  isCurrent?: boolean;
}

export interface AccessTokenEntity {
  id: string;
  userId: string;
  sessionId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface RefreshTokenEntity {
  id: string;
  userId: string;
  sessionId: string;
  tokenHash: string;
  tokenFamilyId: string;
  expiresAt: string;
  revokedAt: string | null;
  replacedByTokenId: string | null;
  createdAt: string;
}

export interface PasswordResetTokenEntity {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface AdminInvitationEntity {
  id: string;
  email: string;
  role: PrivilegedRole;
  tokenHash: string;
  invitedBy: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface ValidatedAccessTokenContext {
  accessTokenId: string;
  accessTokenExpiresAt: string;
  accessTokenRevokedAt: string | null;
  session: UserSessionEntity;
  user: UserEntity;
  permissions: AuthPermission[];
  storeIds: string[];
}

export type RotateRefreshResult =
  | {
      status: 'ROTATED';
      user: UserEntity;
      sessionId: string;
      tokenFamilyId: string;
      accessTokenId: string;
      refreshTokenId: string;
    }
  | {
      status: 'REUSE_DETECTED';
      userId: string;
      sessionId: string;
      tokenFamilyId: string;
    }
  | {
      status:
        | 'NOT_FOUND'
        | 'EXPIRED'
        | 'SESSION_INACTIVE'
        | 'SESSION_EXPIRED'
        | 'ACCOUNT_INACTIVE';
      userId?: string;
      sessionId?: string;
    };

export type ConsumePasswordResetResult =
  | { status: 'RESET'; userId: string }
  | { status: 'NOT_FOUND' | 'ALREADY_USED' | 'EXPIRED'; userId?: string };

export interface RevokeSessionResult {
  sessionId: string;
  accessTokensRevoked: number;
  refreshTokensRevoked: number;
}

export interface RevokeAllSessionsResult {
  userId: string;
  sessionsRevoked: number;
  accessTokensRevoked: number;
  refreshTokensRevoked: number;
}

export interface AuthTokenResponse {
  user: SafeUserDTO;
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  refreshExpiresIn: number;
  sessionId: string;
}

export interface SignupInput {
  fullName: string;
  email: string;
  phoneNumber: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  deviceLabel?: string | null;
}

export interface UpdateProfileInput {
  fullName?: string;
  phoneNumber?: string;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface ResetPasswordInput {
  token: string;
  newPassword: string;
}

export interface CreateAdminInvitationInput {
  email: string;
  role: PrivilegedRole;
}

export interface AcceptAdminInvitationInput {
  inviteToken: string;
  fullName: string;
  phoneNumber: string;
  password: string;
}

export interface ListUsersFilters {
  role?: AuthRole;
  accountStatus?: AccountStatus;
  page: number;
  pageSize: number;
}

export interface PaginatedUsersResult {
  items: SafeUserDTO[];
  page: number;
  pageSize: number;
  total: number;
}

export function toSafeUserDTO(user: UserEntity): SafeUserDTO {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phoneNumber: user.phoneNumber,
    role: user.role,
    accountStatus: user.accountStatus,
    emailVerified: user.emailVerified,
    phoneVerified: user.phoneVerified,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function toSafeSessionDTO(
  session: UserSessionEntity,
  currentSessionId?: string,
): SafeSessionDTO {
  return {
    id: session.id,
    sessionStatus: session.sessionStatus,
    ipAddress: session.ipAddress,
    deviceLabel: session.deviceLabel,
    createdAt: session.createdAt,
    lastActivityAt: session.lastActivityAt,
    expiresAt: session.expiresAt,
    ...(currentSessionId ? { isCurrent: session.id === currentSessionId } : {}),
  };
}
