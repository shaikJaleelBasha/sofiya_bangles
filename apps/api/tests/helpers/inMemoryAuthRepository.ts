import crypto from 'node:crypto';
import { ConflictError } from '../../src/logging/index.js';
import {
  getPermissionsForRole,
  type AccountStatus,
  type AuthPermission,
  type AuthRole,
  type PrivilegedRole,
} from '../../src/modules/auth/auth.constants.js';
import type {
  AuthRepository,
  CreatedSessionResult,
  CreateSessionWithTokensParams,
  CreateUserParams,
  RotateRefreshTokenParams,
} from '../../src/modules/auth/auth.repository.js';
import {
  toSafeUserDTO,
  type AccessTokenEntity,
  type AdminInvitationEntity,
  type ConsumePasswordResetResult,
  type ListUsersFilters,
  type PaginatedUsersResult,
  type PasswordResetTokenEntity,
  type RefreshTokenEntity,
  type RevokeAllSessionsResult,
  type RevokeSessionResult,
  type RotateRefreshResult,
  type UserEntity,
  type UserSessionEntity,
  type ValidatedAccessTokenContext,
} from '../../src/modules/auth/auth.types.js';

export class InMemoryAuthRepository implements AuthRepository {
  public roles = new Map<AuthRole, string>([
    ['USER', crypto.randomUUID()],
    ['BUYER', crypto.randomUUID()],
    ['SELLER', crypto.randomUUID()],
    ['ADMIN', crypto.randomUUID()],
    ['SUPER_ADMIN', crypto.randomUUID()],
  ]);

  public users = new Map<string, UserEntity>();
  public sessions = new Map<string, UserSessionEntity>();
  public accessTokens = new Map<string, AccessTokenEntity>(); // keyed by tokenHash
  public refreshTokens = new Map<string, RefreshTokenEntity>(); // keyed by tokenHash
  public resetTokens = new Map<string, PasswordResetTokenEntity>(); // keyed by tokenHash
  public invitations = new Map<string, AdminInvitationEntity>(); // keyed by tokenHash
  public sellerStores = new Map<string, string[]>();

  async findRoleIdByName(role: AuthRole): Promise<string | null> {
    return this.roles.get(role) ?? null;
  }

  async getPermissionsByRole(role: AuthRole): Promise<AuthPermission[]> {
    return [...getPermissionsForRole(role)];
  }

  async getSellerStoreIds(userId: string): Promise<string[]> {
    return [...(this.sellerStores.get(userId) ?? [])];
  }

  async createUser(params: CreateUserParams): Promise<UserEntity> {
    for (const existing of this.users.values()) {
      if (existing.email === params.email) {
        throw new ConflictError('An account with this email address already exists', 'EMAIL_ALREADY_EXISTS');
      }
      if (existing.phoneNumber === params.phoneNumber) {
        throw new ConflictError('An account with this phone number already exists', 'PHONE_ALREADY_EXISTS');
      }
    }

    const now = new Date().toISOString();
    const user: UserEntity = {
      id: crypto.randomUUID(),
      fullName: params.fullName,
      email: params.email,
      phoneNumber: params.phoneNumber,
      passwordHash: params.passwordHash,
      roleId: this.roles.get(params.role) ?? crypto.randomUUID(),
      role: params.role,
      accountStatus: params.accountStatus ?? 'ACTIVE',
      emailVerified: params.emailVerified ?? false,
      emailVerifiedAt: params.emailVerified ? now : null,
      phoneVerified: params.phoneVerified ?? false,
      phoneVerifiedAt: params.phoneVerified ? now : null,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null,
      passwordChangedAt: now,
      createdAt: now,
      updatedAt: now,
    };

    this.users.set(user.id, user);
    return { ...user };
  }

  async findUserByEmail(email: string): Promise<UserEntity | null> {
    for (const user of this.users.values()) {
      if (user.email === email) return { ...user };
    }
    return null;
  }

  async findUserByPhone(phoneNumber: string): Promise<UserEntity | null> {
    for (const user of this.users.values()) {
      if (user.phoneNumber === phoneNumber) return { ...user };
    }
    return null;
  }

  async findUserById(userId: string): Promise<UserEntity | null> {
    const user = this.users.get(userId);
    return user ? { ...user } : null;
  }

  async countUsersByRole(role: AuthRole): Promise<number> {
    let count = 0;
    for (const user of this.users.values()) {
      if (user.role === role) count += 1;
    }
    return count;
  }

  async updateUserProfile(
    userId: string,
    updates: { fullName?: string; phoneNumber?: string },
  ): Promise<UserEntity> {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found');
    if (updates.phoneNumber) {
      for (const other of this.users.values()) {
        if (other.id !== userId && other.phoneNumber === updates.phoneNumber) {
          throw new ConflictError('An account with this phone number already exists', 'PHONE_ALREADY_EXISTS');
        }
      }
      user.phoneNumber = updates.phoneNumber;
    }
    if (updates.fullName !== undefined) {
      user.fullName = updates.fullName;
    }
    user.updatedAt = new Date().toISOString();
    return { ...user };
  }

  async updateUserPassword(userId: string, passwordHash: string): Promise<void> {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found');
    const now = new Date().toISOString();
    user.passwordHash = passwordHash;
    user.passwordChangedAt = now;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    user.updatedAt = now;
  }

  async updateUserRole(userId: string, role: AuthRole): Promise<UserEntity> {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found');
    user.role = role;
    user.roleId = this.roles.get(role) ?? user.roleId;
    user.updatedAt = new Date().toISOString();
    return { ...user };
  }

  async updateUserAccountStatus(
    userId: string,
    accountStatus: AccountStatus,
  ): Promise<UserEntity> {
    const user = this.users.get(userId);
    if (!user) throw new Error('User not found');
    user.accountStatus = accountStatus;
    if (accountStatus === 'ACTIVE') {
      user.failedLoginAttempts = 0;
      user.lockedUntil = null;
    }
    user.updatedAt = new Date().toISOString();
    return { ...user };
  }

  async recordFailedLogin(
    userId: string,
    failedAttempts: number,
    lockedUntil: string | null,
    accountStatus?: AccountStatus,
  ): Promise<void> {
    const user = this.users.get(userId);
    if (!user) return;
    user.failedLoginAttempts = failedAttempts;
    user.lockedUntil = lockedUntil;
    if (accountStatus) user.accountStatus = accountStatus;
    user.updatedAt = new Date().toISOString();
  }

  async recordSuccessfulLogin(userId: string): Promise<void> {
    const user = this.users.get(userId);
    if (!user) return;
    const now = new Date().toISOString();
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    user.lastLoginAt = now;
    user.updatedAt = now;
  }

  async listUsers(filters: ListUsersFilters): Promise<PaginatedUsersResult> {
    const filtered = Array.from(this.users.values()).filter((u) => {
      if (filters.role && u.role !== filters.role) return false;
      if (filters.accountStatus && u.accountStatus !== filters.accountStatus) return false;
      return true;
    });
    const start = (filters.page - 1) * filters.pageSize;
    const slice = filtered.slice(start, start + filters.pageSize).map(toSafeUserDTO);
    return { items: slice, page: filters.page, pageSize: filters.pageSize, total: filtered.length };
  }

  async createSessionWithTokens(
    params: CreateSessionWithTokensParams,
  ): Promise<CreatedSessionResult> {
    const now = new Date().toISOString();
    const session: UserSessionEntity = {
      id: crypto.randomUUID(),
      userId: params.userId,
      sessionStatus: 'ACTIVE',
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      deviceLabel: params.deviceLabel,
      createdAt: now,
      lastActivityAt: now,
      expiresAt: params.sessionExpiresAt,
      revokedAt: null,
      revocationReason: null,
    };
    this.sessions.set(session.id, session);

    const accessToken: AccessTokenEntity = {
      id: crypto.randomUUID(),
      userId: params.userId,
      sessionId: session.id,
      tokenHash: params.accessTokenHash,
      expiresAt: params.accessTokenExpiresAt,
      revokedAt: null,
      createdAt: now,
    };
    this.accessTokens.set(accessToken.tokenHash, accessToken);

    const refreshToken: RefreshTokenEntity = {
      id: crypto.randomUUID(),
      userId: params.userId,
      sessionId: session.id,
      tokenHash: params.refreshTokenHash,
      tokenFamilyId: params.tokenFamilyId,
      expiresAt: params.refreshTokenExpiresAt,
      revokedAt: null,
      replacedByTokenId: null,
      createdAt: now,
    };
    this.refreshTokens.set(refreshToken.tokenHash, refreshToken);

    return {
      session: { ...session },
      accessTokenId: accessToken.id,
      refreshTokenId: refreshToken.id,
    };
  }

  async validateAccessToken(tokenHash: string): Promise<ValidatedAccessTokenContext | null> {
    const accessToken = this.accessTokens.get(tokenHash);
    if (!accessToken) return null;

    const session = this.sessions.get(accessToken.sessionId);
    const user = this.users.get(accessToken.userId);
    if (!session || !user) return null;

    return {
      accessTokenId: accessToken.id,
      accessTokenExpiresAt: accessToken.expiresAt,
      accessTokenRevokedAt: accessToken.revokedAt,
      session: { ...session },
      user: { ...user },
      permissions: [...getPermissionsForRole(user.role)],
      storeIds: user.role === 'SELLER' ? [...(this.sellerStores.get(user.id) ?? [])] : [],
    };
  }

  async touchSessionActivity(sessionId: string): Promise<void> {
    const session = this.sessions.get(sessionId);
    if (session && session.sessionStatus === 'ACTIVE') {
      session.lastActivityAt = new Date().toISOString();
    }
  }

  async listUserSessions(userId: string): Promise<UserSessionEntity[]> {
    return Array.from(this.sessions.values())
      .filter((s) => s.userId === userId)
      .map((s) => ({ ...s }));
  }

  async findSessionById(sessionId: string): Promise<UserSessionEntity | null> {
    const session = this.sessions.get(sessionId);
    return session ? { ...session } : null;
  }

  async revokeSession(sessionId: string, reason: string): Promise<RevokeSessionResult> {
    const now = new Date().toISOString();
    const session = this.sessions.get(sessionId);
    if (session) {
      if (session.sessionStatus !== 'COMPROMISED') {
        session.sessionStatus = 'REVOKED';
      }
      session.revokedAt = session.revokedAt ?? now;
      session.revocationReason = session.revocationReason ?? reason;
    }

    let accessCount = 0;
    for (const token of this.accessTokens.values()) {
      if (token.sessionId === sessionId && !token.revokedAt) {
        token.revokedAt = now;
        accessCount += 1;
      }
    }

    let refreshCount = 0;
    for (const token of this.refreshTokens.values()) {
      if (token.sessionId === sessionId && !token.revokedAt) {
        token.revokedAt = now;
        refreshCount += 1;
      }
    }

    return { sessionId, accessTokensRevoked: accessCount, refreshTokensRevoked: refreshCount };
  }

  async revokeAllUserSessions(userId: string, reason: string): Promise<RevokeAllSessionsResult> {
    const now = new Date().toISOString();
    let sessionsRevoked = 0;
    for (const session of this.sessions.values()) {
      if (session.userId === userId && session.sessionStatus === 'ACTIVE') {
        session.sessionStatus = 'REVOKED';
        session.revokedAt = session.revokedAt ?? now;
        session.revocationReason = session.revocationReason ?? reason;
        sessionsRevoked += 1;
      }
    }

    let accessTokensRevoked = 0;
    for (const token of this.accessTokens.values()) {
      if (token.userId === userId && !token.revokedAt) {
        token.revokedAt = now;
        accessTokensRevoked += 1;
      }
    }

    let refreshTokensRevoked = 0;
    for (const token of this.refreshTokens.values()) {
      if (token.userId === userId && !token.revokedAt) {
        token.revokedAt = now;
        refreshTokensRevoked += 1;
      }
    }

    return { userId, sessionsRevoked, accessTokensRevoked, refreshTokensRevoked };
  }

  async rotateRefreshToken(params: RotateRefreshTokenParams): Promise<RotateRefreshResult> {
    const now = new Date().toISOString();
    const nowMs = Date.now();
    const token = this.refreshTokens.get(params.currentTokenHash);
    if (!token) {
      return { status: 'NOT_FOUND' };
    }

    // Reuse detection: revoke entire token family + mark session COMPROMISED
    if (token.replacedByTokenId !== null || token.revokedAt !== null) {
      for (const rt of this.refreshTokens.values()) {
        if (rt.tokenFamilyId === token.tokenFamilyId && !rt.revokedAt) {
          rt.revokedAt = now;
        }
      }
      for (const at of this.accessTokens.values()) {
        if (at.sessionId === token.sessionId && !at.revokedAt) {
          at.revokedAt = now;
        }
      }
      const session = this.sessions.get(token.sessionId);
      if (session) {
        session.sessionStatus = 'COMPROMISED';
        session.revokedAt = session.revokedAt ?? now;
        session.revocationReason = 'refresh_token_reuse_detected';
      }
      return {
        status: 'REUSE_DETECTED',
        userId: token.userId,
        sessionId: token.sessionId,
        tokenFamilyId: token.tokenFamilyId,
      };
    }

    if (new Date(token.expiresAt).getTime() <= nowMs) {
      token.revokedAt = now;
      return { status: 'EXPIRED', userId: token.userId, sessionId: token.sessionId };
    }

    const session = this.sessions.get(token.sessionId);
    if (!session || session.sessionStatus !== 'ACTIVE' || session.revokedAt !== null) {
      return { status: 'SESSION_INACTIVE', userId: token.userId, sessionId: token.sessionId };
    }

    if (new Date(session.expiresAt).getTime() <= nowMs) {
      session.sessionStatus = 'EXPIRED';
      session.revokedAt = now;
      return { status: 'SESSION_EXPIRED', userId: token.userId, sessionId: token.sessionId };
    }

    const user = this.users.get(token.userId);
    if (!user || user.accountStatus !== 'ACTIVE') {
      return { status: 'ACCOUNT_INACTIVE', userId: token.userId, sessionId: token.sessionId };
    }

    const newRefresh: RefreshTokenEntity = {
      id: crypto.randomUUID(),
      userId: user.id,
      sessionId: session.id,
      tokenHash: params.newRefreshTokenHash,
      tokenFamilyId: token.tokenFamilyId,
      expiresAt: params.newRefreshTokenExpiresAt,
      revokedAt: null,
      replacedByTokenId: null,
      createdAt: now,
    };
    this.refreshTokens.set(newRefresh.tokenHash, newRefresh);

    token.revokedAt = now;
    token.replacedByTokenId = newRefresh.id;

    for (const at of this.accessTokens.values()) {
      if (at.sessionId === session.id && !at.revokedAt) {
        at.revokedAt = now;
      }
    }

    const newAccess: AccessTokenEntity = {
      id: crypto.randomUUID(),
      userId: user.id,
      sessionId: session.id,
      tokenHash: params.newAccessTokenHash,
      expiresAt: params.newAccessTokenExpiresAt,
      revokedAt: null,
      createdAt: now,
    };
    this.accessTokens.set(newAccess.tokenHash, newAccess);

    session.lastActivityAt = now;
    if (new Date(params.newRefreshTokenExpiresAt).getTime() > new Date(session.expiresAt).getTime()) {
      session.expiresAt = params.newRefreshTokenExpiresAt;
    }

    return {
      status: 'ROTATED',
      user: { ...user },
      sessionId: session.id,
      tokenFamilyId: token.tokenFamilyId,
      accessTokenId: newAccess.id,
      refreshTokenId: newRefresh.id,
    };
  }

  async createPasswordResetToken(params: {
    userId: string;
    tokenHash: string;
    expiresAt: string;
  }): Promise<void> {
    this.resetTokens.set(params.tokenHash, {
      id: crypto.randomUUID(),
      userId: params.userId,
      tokenHash: params.tokenHash,
      expiresAt: params.expiresAt,
      usedAt: null,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    });
  }

  async consumePasswordResetToken(
    tokenHash: string,
    newPasswordHash: string,
  ): Promise<ConsumePasswordResetResult> {
    const now = new Date().toISOString();
    const record = this.resetTokens.get(tokenHash);
    if (!record) return { status: 'NOT_FOUND' };
    if (record.usedAt || record.revokedAt) {
      return { status: 'ALREADY_USED', userId: record.userId };
    }
    if (new Date(record.expiresAt).getTime() <= Date.now()) {
      record.revokedAt = now;
      return { status: 'EXPIRED', userId: record.userId };
    }

    record.usedAt = now;
    for (const other of this.resetTokens.values()) {
      if (other.userId === record.userId && other.id !== record.id && !other.usedAt && !other.revokedAt) {
        other.revokedAt = now;
      }
    }

    await this.updateUserPassword(record.userId, newPasswordHash);
    const user = this.users.get(record.userId);
    if (user && user.accountStatus === 'LOCKED') {
      user.accountStatus = 'ACTIVE';
    }
    await this.revokeAllUserSessions(record.userId, 'password_reset');

    return { status: 'RESET', userId: record.userId };
  }

  async createAdminInvitation(params: {
    email: string;
    role: PrivilegedRole;
    tokenHash: string;
    invitedBy: string | null;
    expiresAt: string;
  }): Promise<AdminInvitationEntity> {
    const invitation: AdminInvitationEntity = {
      id: crypto.randomUUID(),
      email: params.email,
      role: params.role,
      tokenHash: params.tokenHash,
      invitedBy: params.invitedBy,
      expiresAt: params.expiresAt,
      acceptedAt: null,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.invitations.set(invitation.tokenHash, invitation);
    return { ...invitation };
  }

  async findAdminInvitationByHash(tokenHash: string): Promise<AdminInvitationEntity | null> {
    const inv = this.invitations.get(tokenHash);
    return inv ? { ...inv } : null;
  }

  async markAdminInvitationAccepted(invitationId: string): Promise<void> {
    for (const inv of this.invitations.values()) {
      if (inv.id === invitationId) {
        inv.acceptedAt = new Date().toISOString();
      }
    }
  }
}
