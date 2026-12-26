import type { AccountStatus, AuthRole, OnboardingStatus } from './auth.constants.js';

export interface TotpFactorEntity {
  id: string;
  userId: string;
  secretEncrypted: string;
  secretIv: string;
  secretAuthTag: string;
  isVerified: boolean;
  lastUsedTimeStep: number | null;
  recoveryCodesHash: string[];
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MfaChallengeEntity {
  id: string;
  userId: string;
  tokenHash: string;
  purpose: 'LOGIN_TOTP' | 'TOTP_ENROLL';
  attemptsRemaining: number;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

export interface AdminOnboardingLinkEntity {
  id: string;
  invitedByUserId: string;
  targetUserId: string;
  email: string;
  assignedStoreName: string | null;
  assignedStoreId: string | null;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface GovernedUserProfile {
  id: string;
  fullName: string;
  username: string | null;
  email: string;
  phoneNumber: string | null;
  passwordHash: string | null;
  role: AuthRole;
  createdByUserId: string | null;
  accountStatus: AccountStatus;
  onboardingStatus: OnboardingStatus;
  totpEnabled: boolean;
  emailVerified: boolean;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CompleteOnboardingRpcResult {
  status: 'COMPLETED' | 'NOT_FOUND' | 'ALREADY_USED' | 'EXPIRED';
  userId?: string;
  email?: string;
  username?: string;
  role?: AuthRole;
  onboardingStatus?: OnboardingStatus;
}

export interface SafeAdminSummaryDTO {
  id: string;
  fullName: string;
  username: string | null;
  email: string;
  role: AuthRole;
  accountStatus: AccountStatus;
  onboardingStatus: OnboardingStatus;
  totpEnabled: boolean;
  createdAt: string;
}
