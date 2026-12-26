import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import {
  AuthenticationError,
  AuthorizationError,
  ConflictError,
  loggingService,
  NotFoundError,
  TooManyRequestsError,
  ValidationError,
} from '../../logging/index.js';
import {
  type AccountStatus,
  type AuthRole,
  type PrivilegedRole,
  type PublicSignupRole,
  isSuperAdminRole,
  normalizeRole,
} from './auth.constants.js';
import {
  generateAccessToken,
  generateAdminInviteToken,
  generatePasswordResetToken,
  generateRefreshToken,
  hashOpaqueToken,
  hashPassword,
  timingSafeStringEqual,
  verifyDummyPassword,
  verifyPassword,
} from './auth.crypto.js';
import { getAuthRepository, type AuthRepository } from './auth.repository.js';
import {
  recordAuthLoginMetric,
  recordAuthSignupMetric,
  recordAuthTokenRefreshMetric,
  recordAuthTokenValidationFailureMetric,
  withAuthSpan,
} from './auth.telemetry.js';
import {
  toSafeSessionDTO,
  toSafeUserDTO,
  type AcceptAdminInvitationInput,
  type AuthTokenResponse,
  type ChangePasswordInput,
  type CreateAdminInvitationInput,
  type ListUsersFilters,
  type LoginInput,
  type PaginatedUsersResult,
  type ResetPasswordInput,
  type SafeSessionDTO,
  type SafeUserDTO,
  type SignupInput,
  type UpdateProfileInput,
  type ValidatedAccessTokenContext,
} from './auth.types.js';

function addSecondsIso(seconds: number): string {
  return new Date(Date.now() + seconds * 1000).toISOString();
}

export class AuthService {
  private get repo(): AuthRepository {
    return getAuthRepository();
  }

  public async signup(
    role: PublicSignupRole,
    input: SignupInput,
  ): Promise<{ user: SafeUserDTO }> {
    return withAuthSpan('auth.signup', { 'auth.operation': 'signup', 'auth.role': role }, async (span) => {
      try {
        const existingByEmail = await this.repo.findUserByEmail(input.email);
        if (existingByEmail) {
          throw new ConflictError(
            'An account with this email address already exists',
            'EMAIL_ALREADY_EXISTS',
            undefined,
            'AuthService',
          );
        }

        const existingByPhone = await this.repo.findUserByPhone(input.phoneNumber);
        if (existingByPhone) {
          throw new ConflictError(
            'An account with this phone number already exists',
            'PHONE_ALREADY_EXISTS',
            undefined,
            'AuthService',
          );
        }

        const passwordHash = await hashPassword(input.password);
        const user = await this.repo.createUser({
          fullName: input.fullName,
          email: input.email,
          phoneNumber: input.phoneNumber,
          passwordHash,
          role,
          accountStatus: 'ACTIVE',
          emailVerified: false,
          phoneVerified: false,
        });

        span.setAttribute('auth.user_id', user.id);
        recordAuthSignupMetric(role, 'success');

        await loggingService.recordAudit({
          action: 'SIGNUP_SUCCESS',
          entityType: 'user',
          entityId: user.id,
          actorId: user.id,
          actorRole: user.role,
          status: 'success',
          critical: true,
          metadata: { role: user.role },
        });

        loggingService.info({
          moduleContext: 'AuthService',
          message: 'User account registered successfully',
          metadata: { userId: user.id, role: user.role },
        });

        return { user: toSafeUserDTO(user) };
      } catch (err) {
        const reason = err instanceof ConflictError ? err.code : 'SIGNUP_ERROR';
        recordAuthSignupMetric(role, 'failure', reason);

        await loggingService.recordAudit({
          action: 'SIGNUP_FAILED',
          entityType: 'user',
          status: 'failure',
          metadata: { role, reason },
        });
        throw err;
      }
    });
  }

  public async login(input: LoginInput): Promise<AuthTokenResponse> {
    return withAuthSpan('auth.login', { 'auth.operation': 'login' }, async (span) => {
      const user = await this.repo.findUserByEmail(input.email);

      if (!user) {
        // Reduce timing side-channel for email enumeration
        await verifyDummyPassword(input.password);
        recordAuthLoginMetric('failure', 'invalid_credentials');
        await loggingService.recordSecurityEvent({
          eventType: 'LOGIN_FAILED',
          severity: 'MEDIUM',
          description: 'Authentication failed for invalid credentials',
          immediate: true,
        });
        await loggingService.recordAudit({
          action: 'LOGIN_FAILED',
          entityType: 'auth_session',
          status: 'failure',
          critical: true,
          metadata: { reason: 'invalid_credentials' },
        });
        throw new AuthenticationError('Invalid email or password', undefined, 'AuthService');
      }

      span.setAttribute('auth.user_id', user.id);
      span.setAttribute('auth.role', user.role);

      // Enforce temporary lockout window for brute-force protection
      if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
        recordAuthLoginMetric('failure', 'account_locked');
        await loggingService.recordSecurityEvent({
          eventType: 'ACCOUNT_LOCKED',
          severity: 'HIGH',
          description: 'Login attempted on temporarily locked account',
          actorId: user.id,
          actorRole: user.role,
          immediate: true,
        });
        throw new TooManyRequestsError(
          'Too many failed login attempts. Please try again later.',
          'ACCOUNT_LOCKED',
          undefined,
          'AuthService',
        );
      }

      const passwordMatches = await verifyPassword(input.password, user.passwordHash);
      if (!passwordMatches) {
        const nextAttempts = user.failedLoginAttempts + 1;
        const shouldLock = nextAttempts >= env.AUTH_MAX_FAILED_LOGIN_ATTEMPTS;
        const lockedUntil = shouldLock ? addSecondsIso(env.AUTH_LOCKOUT_DURATION_SECONDS) : null;

        await this.repo.recordFailedLogin(
          user.id,
          nextAttempts,
          lockedUntil,
          shouldLock ? 'LOCKED' : undefined,
        );

        recordAuthLoginMetric('failure', shouldLock ? 'account_locked' : 'invalid_credentials');

        await loggingService.recordSecurityEvent({
          eventType: shouldLock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
          severity: shouldLock ? 'HIGH' : 'MEDIUM',
          description: shouldLock
            ? 'Account temporarily locked after repeated failed login attempts'
            : 'Authentication failed due to invalid credentials',
          actorId: user.id,
          actorRole: user.role,
          immediate: true,
          metadata: { failedAttempts: nextAttempts },
        });

        await loggingService.recordAudit({
          action: shouldLock ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
          entityType: 'auth_session',
          entityId: user.id,
          actorId: user.id,
          actorRole: user.role,
          status: 'failure',
          critical: true,
          metadata: { reason: shouldLock ? 'max_failed_attempts' : 'invalid_credentials' },
        });

        if (shouldLock) {
          throw new TooManyRequestsError(
            'Too many failed login attempts. Please try again later.',
            'ACCOUNT_LOCKED',
            undefined,
            'AuthService',
          );
        }
        throw new AuthenticationError('Invalid email or password', undefined, 'AuthService');
      }

      // If previous lock window expired, allow account status check to treat it as active
      const lockExpired =
        user.accountStatus === 'LOCKED' &&
        (!user.lockedUntil || new Date(user.lockedUntil).getTime() <= Date.now());

      if (user.accountStatus !== 'ACTIVE' && !lockExpired) {
        recordAuthLoginMetric('failure', 'account_inactive');
        await loggingService.recordAudit({
          action: 'LOGIN_FAILED',
          entityType: 'auth_session',
          entityId: user.id,
          actorId: user.id,
          actorRole: user.role,
          status: 'failure',
          critical: true,
          metadata: { reason: 'account_inactive', accountStatus: user.accountStatus },
        });
        throw new AuthorizationError(
          'Your account is not active. Please contact support.',
          undefined,
          'AuthService',
        );
      }

      if (lockExpired) {
        await this.repo.updateUserAccountStatus(user.id, 'ACTIVE');
        user.accountStatus = 'ACTIVE';
      }

      if (env.AUTH_REQUIRE_EMAIL_VERIFICATION && !user.emailVerified) {
        recordAuthLoginMetric('failure', 'email_unverified');
        throw new AuthorizationError(
          'Email verification is required before logging in.',
          undefined,
          'AuthService',
        );
      }

      if (env.AUTH_REQUIRE_PHONE_VERIFICATION && !user.phoneVerified) {
        recordAuthLoginMetric('failure', 'phone_unverified');
        throw new AuthorizationError(
          'Phone verification is required before logging in.',
          undefined,
          'AuthService',
        );
      }

      // Create opaque access + refresh tokens and bind both to a new session
      const rawAccessToken = generateAccessToken();
      const rawRefreshToken = generateRefreshToken();
      const accessTokenHash = hashOpaqueToken(rawAccessToken);
      const refreshTokenHash = hashOpaqueToken(rawRefreshToken);
      const tokenFamilyId = crypto.randomUUID();

      const { session } = await this.repo.createSessionWithTokens({
        userId: user.id,
        sessionExpiresAt: addSecondsIso(env.REFRESH_TOKEN_TTL_SECONDS),
        ipAddress: input.ipAddress ?? null,
        userAgent: input.userAgent ?? null,
        deviceLabel: input.deviceLabel ?? null,
        accessTokenHash,
        accessTokenExpiresAt: addSecondsIso(env.ACCESS_TOKEN_TTL_SECONDS),
        refreshTokenHash,
        refreshTokenExpiresAt: addSecondsIso(env.REFRESH_TOKEN_TTL_SECONDS),
        tokenFamilyId,
      });

      await this.repo.recordSuccessfulLogin(user.id);

      span.setAttribute('auth.session_id', session.id);
      recordAuthLoginMetric('success');

      await loggingService.recordAudit({
        action: 'LOGIN_SUCCESS',
        entityType: 'auth_session',
        entityId: session.id,
        actorId: user.id,
        actorRole: user.role,
        status: 'success',
        critical: true,
        metadata: { sessionId: session.id },
      });

      loggingService.info({
        moduleContext: 'AuthService',
        message: 'User authenticated successfully with opaque tokens',
        metadata: { userId: user.id, role: user.role, sessionId: session.id },
      });

      return {
        user: toSafeUserDTO(user),
        accessToken: rawAccessToken,
        refreshToken: rawRefreshToken,
        tokenType: 'Bearer',
        expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
        refreshExpiresIn: env.REFRESH_TOKEN_TTL_SECONDS,
        sessionId: session.id,
      };
    });
  }

  public async validateAccessToken(rawToken: string): Promise<ValidatedAccessTokenContext | null> {
    return withAuthSpan(
      'auth.token.validate',
      { 'auth.operation': 'validate_access_token', 'auth.token_type': 'opaque_access' },
      async (span) => {
        const tokenHash = hashOpaqueToken(rawToken);
        const context = await this.repo.validateAccessToken(tokenHash);

        if (!context) {
          recordAuthTokenValidationFailureMetric('not_found');
          return null;
        }

        const nowMs = Date.now();
        if (context.accessTokenRevokedAt) {
          recordAuthTokenValidationFailureMetric('revoked');
          return null;
        }

        if (new Date(context.accessTokenExpiresAt).getTime() <= nowMs) {
          recordAuthTokenValidationFailureMetric('expired');
          return null;
        }

        if (
          context.session.sessionStatus !== 'ACTIVE' ||
          context.session.revokedAt !== null ||
          new Date(context.session.expiresAt).getTime() <= nowMs
        ) {
          recordAuthTokenValidationFailureMetric('session_inactive');
          return null;
        }

        if (context.user.accountStatus !== 'ACTIVE') {
          recordAuthTokenValidationFailureMetric('account_inactive');
          return null;
        }

        span.setAttribute('auth.user_id', context.user.id);
        span.setAttribute('auth.role', context.user.role);
        span.setAttribute('auth.session_id', context.session.id);

        // Best-effort session activity timestamp update
        void this.repo.touchSessionActivity(context.session.id).catch(() => {});

        return context;
      },
    );
  }

  public async refreshTokens(rawRefreshToken: string): Promise<AuthTokenResponse> {
    return withAuthSpan(
      'auth.token.refresh',
      { 'auth.operation': 'refresh_tokens', 'auth.token_type': 'opaque_refresh' },
      async (span) => {
        const currentTokenHash = hashOpaqueToken(rawRefreshToken);
        const newAccessToken = generateAccessToken();
        const newRefreshToken = generateRefreshToken();

        const result = await this.repo.rotateRefreshToken({
          currentTokenHash,
          newAccessTokenHash: hashOpaqueToken(newAccessToken),
          newAccessTokenExpiresAt: addSecondsIso(env.ACCESS_TOKEN_TTL_SECONDS),
          newRefreshTokenHash: hashOpaqueToken(newRefreshToken),
          newRefreshTokenExpiresAt: addSecondsIso(env.REFRESH_TOKEN_TTL_SECONDS),
        });

        if (result.status === 'REUSE_DETECTED') {
          recordAuthTokenRefreshMetric('failure', 'reuse_detected');
          span.setAttribute('auth.user_id', result.userId);
          span.setAttribute('auth.session_id', result.sessionId);

          await loggingService.recordSecurityEvent({
            eventType: 'REFRESH_TOKEN_REUSE_DETECTED',
            severity: 'CRITICAL',
            description:
              'Rotated or revoked refresh token reused; token family and session compromised/revoked',
            actorId: result.userId,
            immediate: true,
            metadata: { sessionId: result.sessionId, tokenFamilyId: result.tokenFamilyId },
          });

          await loggingService.recordAudit({
            action: 'REFRESH_TOKEN_REUSE_DETECTED',
            entityType: 'auth_session',
            entityId: result.sessionId,
            actorId: result.userId,
            status: 'failure',
            critical: true,
            metadata: { tokenFamilyId: result.tokenFamilyId },
          });

          throw new AuthenticationError(
            'Refresh token reuse detected. Session has been revoked for security.',
            undefined,
            'AuthService',
          );
        }

        if (result.status !== 'ROTATED') {
          const reason = result.status.toLowerCase();
          recordAuthTokenRefreshMetric('failure', reason);

          await loggingService.recordSecurityEvent({
            eventType: 'INVALID_REFRESH_TOKEN',
            severity: 'HIGH',
            description: `Refresh token rejected (${reason})`,
            actorId: result.userId ?? null,
            immediate: true,
            metadata: { reason, sessionId: result.sessionId ?? null },
          });

          await loggingService.recordAudit({
            action: 'INVALID_REFRESH_TOKEN',
            entityType: 'auth_session',
            entityId: result.sessionId ?? null,
            actorId: result.userId ?? null,
            status: 'failure',
            critical: true,
            metadata: { reason },
          });

          throw new AuthenticationError(
            'Invalid, expired, or revoked refresh token',
            undefined,
            'AuthService',
          );
        }

        span.setAttribute('auth.user_id', result.user.id);
        span.setAttribute('auth.role', result.user.role);
        span.setAttribute('auth.session_id', result.sessionId);
        recordAuthTokenRefreshMetric('success');

        await loggingService.recordAudit({
          action: 'TOKEN_REFRESH',
          entityType: 'auth_session',
          entityId: result.sessionId,
          actorId: result.user.id,
          actorRole: result.user.role,
          status: 'success',
          metadata: { tokenFamilyId: result.tokenFamilyId },
        });

        return {
          user: toSafeUserDTO(result.user),
          accessToken: newAccessToken,
          refreshToken: newRefreshToken,
          tokenType: 'Bearer',
          expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
          refreshExpiresIn: env.REFRESH_TOKEN_TTL_SECONDS,
          sessionId: result.sessionId,
        };
      },
    );
  }

  public async logout(userId: string, role: string, sessionId?: string): Promise<void> {
    return withAuthSpan(
      'auth.logout',
      {
        'auth.operation': 'logout',
        'auth.user_id': userId,
        'auth.role': role,
        ...(sessionId ? { 'auth.session_id': sessionId } : {}),
      },
      async () => {
        if (sessionId) {
          await withAuthSpan(
            'auth.token.revoke',
            { 'auth.operation': 'revoke_session', 'auth.session_id': sessionId },
            async () => {
              await this.repo.revokeSession(sessionId, 'user_logout');
            },
          );
        }

        await loggingService.recordAudit({
          action: 'LOGOUT',
          entityType: 'auth_session',
          entityId: sessionId ?? userId,
          actorId: userId,
          actorRole: role,
          status: 'success',
          critical: true,
        });
      },
    );
  }

  public async logoutAll(
    userId: string,
    role: string,
  ): Promise<{ sessionsRevoked: number; accessTokensRevoked: number; refreshTokensRevoked: number }> {
    return withAuthSpan(
      'auth.token.revoke',
      { 'auth.operation': 'logout_all', 'auth.user_id': userId, 'auth.role': role },
      async () => {
        const result = await this.repo.revokeAllUserSessions(userId, 'logout_all');

        await loggingService.recordAudit({
          action: 'LOGOUT_ALL',
          entityType: 'user',
          entityId: userId,
          actorId: userId,
          actorRole: role,
          status: 'success',
          critical: true,
          metadata: {
            sessionsRevoked: result.sessionsRevoked,
            accessTokensRevoked: result.accessTokensRevoked,
            refreshTokensRevoked: result.refreshTokensRevoked,
          },
        });

        return {
          sessionsRevoked: result.sessionsRevoked,
          accessTokensRevoked: result.accessTokensRevoked,
          refreshTokensRevoked: result.refreshTokensRevoked,
        };
      },
    );
  }

  public async getProfile(userId: string): Promise<SafeUserDTO> {
    const user = await this.repo.findUserById(userId);
    if (!user) {
      throw new NotFoundError('User account not found', undefined, 'AuthService');
    }
    return toSafeUserDTO(user);
  }

  public async updateProfile(
    userId: string,
    role: string,
    input: UpdateProfileInput,
  ): Promise<SafeUserDTO> {
    const updated = await this.repo.updateUserProfile(userId, input);
    await loggingService.recordAudit({
      action: 'PROFILE_UPDATED',
      entityType: 'user',
      entityId: userId,
      actorId: userId,
      actorRole: role,
      status: 'success',
      changeSet: {
        updatedFields: Object.keys(input).filter(
          (k) => input[k as keyof UpdateProfileInput] !== undefined,
        ),
      },
    });
    return toSafeUserDTO(updated);
  }

  public async listSessions(userId: string, currentSessionId?: string): Promise<SafeSessionDTO[]> {
    const sessions = await this.repo.listUserSessions(userId);
    return sessions.map((session) => toSafeSessionDTO(session, currentSessionId));
  }

  public async revokeOwnedSession(
    userId: string,
    role: string,
    targetSessionId: string,
  ): Promise<void> {
    const session = await this.repo.findSessionById(targetSessionId);
    if (!session) {
      throw new NotFoundError('Session not found', undefined, 'AuthService');
    }
    if (session.userId !== userId && !isSuperAdminRole(role)) {
      await loggingService.recordSecurityEvent({
        eventType: 'ACCESS_DENIED',
        severity: 'HIGH',
        description: 'Attempt to revoke another user session blocked',
        actorId: userId,
        actorRole: role,
        metadata: { targetSessionId },
      });
      throw new AuthorizationError('You are not authorized to revoke this session', undefined, 'AuthService');
    }

    await withAuthSpan(
      'auth.token.revoke',
      { 'auth.operation': 'revoke_owned_session', 'auth.session_id': targetSessionId },
      async () => {
        await this.repo.revokeSession(targetSessionId, 'user_session_revoked');
      },
    );

    await loggingService.recordAudit({
      action: 'SESSION_REVOKED',
      entityType: 'auth_session',
      entityId: targetSessionId,
      actorId: userId,
      actorRole: role,
      status: 'success',
      critical: true,
    });
  }

  public async changePassword(
    userId: string,
    role: string,
    input: ChangePasswordInput,
  ): Promise<void> {
    return withAuthSpan(
      'auth.password.change',
      { 'auth.operation': 'change_password', 'auth.user_id': userId },
      async () => {
        const user = await this.repo.findUserById(userId);
        if (!user) {
          throw new NotFoundError('User account not found', undefined, 'AuthService');
        }

        const matches = await verifyPassword(input.currentPassword, user.passwordHash);
        if (!matches) {
          await loggingService.recordSecurityEvent({
            eventType: 'LOGIN_FAILED',
            severity: 'MEDIUM',
            description: 'Incorrect current password supplied during password change',
            actorId: userId,
            actorRole: role,
          });
          throw new AuthenticationError('Current password is incorrect', undefined, 'AuthService');
        }

        const newHash = await hashPassword(input.newPassword);
        await this.repo.updateUserPassword(userId, newHash);
        // Revoke all active sessions & tokens after password change
        await this.repo.revokeAllUserSessions(userId, 'password_changed');

        await loggingService.recordAudit({
          action: 'PASSWORD_CHANGED',
          entityType: 'user',
          entityId: userId,
          actorId: userId,
          actorRole: role,
          status: 'success',
          critical: true,
        });
      },
    );
  }

  public async forgotPassword(email: string): Promise<{ resetToken?: string }> {
    return withAuthSpan('auth.password.forgot', { 'auth.operation': 'forgot_password' }, async () => {
      const user = await this.repo.findUserByEmail(email);

      // Never reveal whether the email exists
      if (!user || user.accountStatus === 'DEACTIVATED') {
        await loggingService.recordAudit({
          action: 'PASSWORD_RESET_REQUESTED',
          entityType: 'user',
          status: 'success',
          metadata: { matchedAccount: false },
        });
        return {};
      }

      const rawResetToken = generatePasswordResetToken();
      await this.repo.createPasswordResetToken({
        userId: user.id,
        tokenHash: hashOpaqueToken(rawResetToken),
        expiresAt: addSecondsIso(env.PASSWORD_RESET_TOKEN_TTL_SECONDS),
      });

      await loggingService.recordAudit({
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'user',
        entityId: user.id,
        actorId: user.id,
        actorRole: user.role,
        status: 'success',
        critical: true,
      });

      // Only expose reset token in dev/test when explicitly enabled for local verification
      const canExpose =
        env.AUTH_EXPOSE_RESET_TOKEN_IN_RESPONSE &&
        (env.NODE_ENV === 'development' || env.NODE_ENV === 'test');

      return canExpose ? { resetToken: rawResetToken } : {};
    });
  }

  public async resetPassword(input: ResetPasswordInput): Promise<void> {
    return withAuthSpan('auth.password.reset', { 'auth.operation': 'reset_password' }, async () => {
      const newPasswordHash = await hashPassword(input.newPassword);
      const tokenHash = hashOpaqueToken(input.token);
      const result = await this.repo.consumePasswordResetToken(tokenHash, newPasswordHash);

      if (result.status !== 'RESET') {
        throw new ValidationError(
          'Invalid, expired, or already used password reset token',
          undefined,
          'AuthService',
        );
      }

      await loggingService.recordAudit({
        action: 'PASSWORD_RESET_COMPLETED',
        entityType: 'user',
        entityId: result.userId,
        actorId: result.userId,
        status: 'success',
        critical: true,
      });
    });
  }

  /**
   * Protected one-time SUPER_ADMIN bootstrap.
   * Only succeeds if `SUPER_ADMIN_BOOTSTRAP_SECRET` matches AND no SUPER_ADMIN exists yet.
   */
  public async bootstrapSuperAdmin(
    providedSecret: string | undefined,
    input: SignupInput,
  ): Promise<{ user: SafeUserDTO }> {
    return withAuthSpan(
      'auth.admin.provision',
      { 'auth.operation': 'bootstrap_super_admin', 'auth.role': 'SUPER_ADMIN' },
      async (span) => {
        if (!env.SUPER_ADMIN_BOOTSTRAP_SECRET) {
          throw new AuthorizationError(
            'SUPER_ADMIN bootstrap is disabled',
            { code: 'BOOTSTRAP_DISABLED' },
            'AuthService',
          );
        }

        if (!providedSecret || !timingSafeStringEqual(providedSecret, env.SUPER_ADMIN_BOOTSTRAP_SECRET)) {
          await loggingService.recordSecurityEvent({
            eventType: 'PRIVILEGE_ESCALATION_ATTEMPT',
            severity: 'CRITICAL',
            description: 'Invalid bootstrap secret supplied to SUPER_ADMIN bootstrap endpoint',
            immediate: true,
          });
          throw new AuthenticationError('Invalid bootstrap secret', undefined, 'AuthService');
        }

        const existingSuperAdmins = await this.repo.countUsersByRole('SUPER_ADMIN');
        if (existingSuperAdmins > 0) {
          throw new ConflictError(
            'SUPER_ADMIN has already been bootstrapped. Use the invitation workflow instead.',
            'BOOTSTRAP_ALREADY_COMPLETED',
            undefined,
            'AuthService',
          );
        }

        const passwordHash = await hashPassword(input.password);
        const user = await this.repo.createUser({
          fullName: input.fullName,
          email: input.email,
          phoneNumber: input.phoneNumber,
          passwordHash,
          role: 'SUPER_ADMIN',
          accountStatus: 'ACTIVE',
          emailVerified: true,
          phoneVerified: true,
        });

        span.setAttribute('auth.user_id', user.id);

        await loggingService.recordAudit({
          action: 'ADMIN_BOOTSTRAPPED',
          entityType: 'user',
          entityId: user.id,
          actorId: user.id,
          actorRole: 'SUPER_ADMIN',
          status: 'success',
          critical: true,
        });

        return { user: toSafeUserDTO(user) };
      },
    );
  }

  public async createAdminInvitation(
    actorId: string,
    actorRole: string,
    input: CreateAdminInvitationInput,
  ): Promise<{
    invitationId: string;
    email: string;
    role: PrivilegedRole;
    expiresAt: string;
    inviteToken: string;
  }> {
    return withAuthSpan(
      'auth.admin.provision',
      { 'auth.operation': 'create_admin_invitation', 'auth.role': input.role },
      async () => {
        // Only SUPER_ADMIN can invite another SUPER_ADMIN
        if (input.role === 'SUPER_ADMIN' && !isSuperAdminRole(actorRole)) {
          await loggingService.recordSecurityEvent({
            eventType: 'PRIVILEGE_ESCALATION_ATTEMPT',
            severity: 'CRITICAL',
            description: 'Non-SUPER_ADMIN attempted to invite a SUPER_ADMIN',
            actorId,
            actorRole,
            immediate: true,
          });
          throw new AuthorizationError(
            'Only SUPER_ADMIN may invite another SUPER_ADMIN',
            undefined,
            'AuthService',
          );
        }

        const rawInviteToken = generateAdminInviteToken();
        const expiresAt = addSecondsIso(env.ADMIN_INVITE_TOKEN_TTL_SECONDS);

        const invitation = await this.repo.createAdminInvitation({
          email: input.email,
          role: input.role,
          tokenHash: hashOpaqueToken(rawInviteToken),
          invitedBy: actorId,
          expiresAt,
        });

        await loggingService.recordAudit({
          action: 'ADMIN_INVITATION_CREATED',
          entityType: 'admin_invitation',
          entityId: invitation.id,
          actorId,
          actorRole,
          status: 'success',
          critical: true,
          metadata: { invitedRole: input.role },
        });

        return {
          invitationId: invitation.id,
          email: invitation.email,
          role: invitation.role,
          expiresAt: invitation.expiresAt,
          inviteToken: rawInviteToken,
        };
      },
    );
  }

  public async acceptAdminInvitation(input: AcceptAdminInvitationInput): Promise<{ user: SafeUserDTO }> {
    return withAuthSpan(
      'auth.admin.provision',
      { 'auth.operation': 'accept_admin_invitation' },
      async (span) => {
        const tokenHash = hashOpaqueToken(input.inviteToken);
        const invitation = await this.repo.findAdminInvitationByHash(tokenHash);

        if (
          !invitation ||
          invitation.acceptedAt ||
          invitation.revokedAt ||
          new Date(invitation.expiresAt).getTime() <= Date.now()
        ) {
          throw new ValidationError(
            'Invalid, expired, or already accepted admin invitation token',
            undefined,
            'AuthService',
          );
        }

        const existingByEmail = await this.repo.findUserByEmail(invitation.email);
        if (existingByEmail) {
          throw new ConflictError(
            'An account with this email address already exists',
            'EMAIL_ALREADY_EXISTS',
            undefined,
            'AuthService',
          );
        }

        const existingByPhone = await this.repo.findUserByPhone(input.phoneNumber);
        if (existingByPhone) {
          throw new ConflictError(
            'An account with this phone number already exists',
            'PHONE_ALREADY_EXISTS',
            undefined,
            'AuthService',
          );
        }

        const passwordHash = await hashPassword(input.password);
        const user = await this.repo.createUser({
          fullName: input.fullName,
          email: invitation.email,
          phoneNumber: input.phoneNumber,
          passwordHash,
          role: invitation.role,
          accountStatus: 'ACTIVE',
          emailVerified: true,
          phoneVerified: false,
        });

        await this.repo.markAdminInvitationAccepted(invitation.id);

        span.setAttribute('auth.user_id', user.id);
        span.setAttribute('auth.role', user.role);

        await loggingService.recordAudit({
          action: 'ADMIN_INVITATION_ACCEPTED',
          entityType: 'user',
          entityId: user.id,
          actorId: user.id,
          actorRole: user.role,
          status: 'success',
          critical: true,
          metadata: { invitationId: invitation.id, role: user.role },
        });

        return { user: toSafeUserDTO(user) };
      },
    );
  }

  public async listUsers(filters: ListUsersFilters): Promise<PaginatedUsersResult> {
    return this.repo.listUsers(filters);
  }

  public async updateUserRole(
    actorId: string,
    actorRole: string,
    targetUserId: string,
    newRole: AuthRole,
  ): Promise<SafeUserDTO> {
    if (!isSuperAdminRole(actorRole)) {
      await loggingService.recordSecurityEvent({
        eventType: 'PRIVILEGE_ESCALATION_ATTEMPT',
        severity: 'CRITICAL',
        description: 'Non-SUPER_ADMIN attempted to change user role',
        actorId,
        actorRole,
        immediate: true,
        metadata: { targetUserId, requestedRole: newRole },
      });
      throw new AuthorizationError('Only SUPER_ADMIN can modify user roles', undefined, 'AuthService');
    }

    const target = await this.repo.findUserById(targetUserId);
    if (!target) {
      throw new NotFoundError('Target user not found', undefined, 'AuthService');
    }

    if (actorId === targetUserId && newRole !== 'SUPER_ADMIN') {
      throw new ValidationError(
        'SUPER_ADMIN cannot demote their own account',
        undefined,
        'AuthService',
      );
    }

    const updated = await this.repo.updateUserRole(targetUserId, newRole);
    // Revoke target sessions so new role/permissions take effect immediately
    await this.repo.revokeAllUserSessions(targetUserId, 'role_changed');

    await loggingService.recordAudit({
      action: 'USER_ROLE_UPDATED',
      entityType: 'user',
      entityId: targetUserId,
      actorId,
      actorRole,
      status: 'success',
      critical: true,
      changeSet: { before: target.role, after: newRole },
    });

    return toSafeUserDTO(updated);
  }

  public async updateUserAccountStatus(
    actorId: string,
    actorRole: string,
    targetUserId: string,
    accountStatus: AccountStatus,
  ): Promise<SafeUserDTO> {
    const target = await this.repo.findUserById(targetUserId);
    if (!target) {
      throw new NotFoundError('Target user not found', undefined, 'AuthService');
    }

    const normalizedActor = normalizeRole(actorRole);
    if (target.role === 'SUPER_ADMIN' && normalizedActor !== 'SUPER_ADMIN') {
      await loggingService.recordSecurityEvent({
        eventType: 'PRIVILEGE_ESCALATION_ATTEMPT',
        severity: 'CRITICAL',
        description: 'ADMIN attempted to modify a SUPER_ADMIN account status',
        actorId,
        actorRole,
        immediate: true,
        metadata: { targetUserId, requestedStatus: accountStatus },
      });
      throw new AuthorizationError(
        'ADMIN cannot modify a SUPER_ADMIN account',
        undefined,
        'AuthService',
      );
    }

    if (actorId === targetUserId && accountStatus !== 'ACTIVE') {
      throw new ValidationError('You cannot deactivate or suspend your own account', undefined, 'AuthService');
    }

    const updated = await this.repo.updateUserAccountStatus(targetUserId, accountStatus);
    if (accountStatus !== 'ACTIVE') {
      await this.repo.revokeAllUserSessions(targetUserId, `account_${accountStatus.toLowerCase()}`);
    }

    await loggingService.recordAudit({
      action: 'USER_STATUS_UPDATED',
      entityType: 'user',
      entityId: targetUserId,
      actorId,
      actorRole,
      status: 'success',
      critical: true,
      changeSet: { before: target.accountStatus, after: accountStatus },
    });

    return toSafeUserDTO(updated);
  }
}

export const authService = new AuthService();
