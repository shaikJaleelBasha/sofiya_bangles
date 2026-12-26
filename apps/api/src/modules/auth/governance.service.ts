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
import { catalogService } from '../catalog/catalog.service.js';
import { getCatalogRepository } from '../catalog/catalog.repository.js';
import { evaluateAbacPolicy } from './abac.policy.js';
import {
  type AccountStatus,
  MAGIC_LINK_TOKEN_PREFIX,
  MFA_CHALLENGE_TOKEN_PREFIX,
} from './auth.constants.js';
import {
  generateAccessToken,
  generateOpaqueToken,
  generateRefreshToken,
  hashOpaqueToken,
  hashPassword,
  timingSafeStringEqual,
  verifyDummyPassword,
  verifyPassword,
} from './auth.crypto.js';
import { getAuthRepository } from './auth.repository.js';
import {
  recordAuthLoginMetric,
  recordAuthorizationFailureMetric,
  withAuthSpan,
} from './auth.telemetry.js';
import { getGovernanceRepository, type GovernanceRepository } from './governance.repository.js';
import type { GovernedUserProfile, SafeAdminSummaryDTO } from './governance.types.js';
import { getMailerAdapter } from './mailer.service.js';
import {
  buildOtpAuthUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode,
} from './totp.service.js';

function addSecondsIso(seconds: number): string {
  return new Date(Date.now() + seconds * 1000).toISOString();
}

function toSafeAdminSummary(user: GovernedUserProfile): SafeAdminSummaryDTO {
  return {
    id: user.id,
    fullName: user.fullName,
    username: user.username,
    email: user.email,
    role: user.role,
    accountStatus: user.accountStatus,
    onboardingStatus: user.onboardingStatus,
    totpEnabled: user.totpEnabled,
    createdAt: user.createdAt,
  };
}

export interface IssuedSessionPayload {
  user: {
    id: string;
    fullName: string;
    username: string | null;
    email: string;
    role: string;
    onboardingStatus: string;
    totpEnabled: boolean;
  };
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  refreshExpiresIn: number;
  sessionId: string;
  mfaVerified: boolean;
}

export class GovernanceService {
  private get repo(): GovernanceRepository {
    return getGovernanceRepository();
  }

  private async issueSession(
    user: GovernedUserProfile,
    mfaVerified: boolean,
    authMethod: 'password' | 'password+totp' | 'magic_link' | 'bootstrap',
    meta: { ipAddress?: string | null; userAgent?: string | null; deviceLabel?: string | null } = {},
  ): Promise<IssuedSessionPayload> {
    const rawAccess = generateAccessToken();
    const rawRefresh = generateRefreshToken();

    const { sessionId } = await this.repo.createMfaAwareSession({
      userId: user.id,
      mfaVerified,
      authMethod,
      ipAddress: meta.ipAddress ?? null,
      userAgent: meta.userAgent ?? null,
      deviceLabel: meta.deviceLabel ?? null,
      sessionExpiresAt: addSecondsIso(env.REFRESH_TOKEN_TTL_SECONDS),
      accessTokenHash: hashOpaqueToken(rawAccess),
      accessTokenExpiresAt: addSecondsIso(env.ACCESS_TOKEN_TTL_SECONDS),
      refreshTokenHash: hashOpaqueToken(rawRefresh),
      refreshTokenExpiresAt: addSecondsIso(env.REFRESH_TOKEN_TTL_SECONDS),
      tokenFamilyId: crypto.randomUUID(),
    });

    return {
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        email: user.email,
        role: user.role,
        onboardingStatus: user.onboardingStatus,
        totpEnabled: user.totpEnabled,
      },
      accessToken: rawAccess,
      refreshToken: rawRefresh,
      tokenType: 'Bearer',
      expiresIn: env.ACCESS_TOKEN_TTL_SECONDS,
      refreshExpiresIn: env.REFRESH_TOKEN_TTL_SECONDS,
      sessionId,
      mfaVerified,
    };
  }

  /**
   * One-time SUPER_ADMIN setup enforcing strictly ONE SUPER_ADMIN in the system.
   * Starts in `PENDING_TOTP` so TOTP MFA is set up right away.
   */
  public async bootstrapSingleSuperAdmin(
    providedSecret: string | undefined,
    input: {
      fullName: string;
      username: string;
      email: string;
      phoneNumber?: string;
      password: string;
    },
  ): Promise<IssuedSessionPayload> {
    return withAuthSpan('auth.admin.provision', { 'auth.operation': 'bootstrap_single_super_admin' }, async () => {
      if (!env.SUPER_ADMIN_BOOTSTRAP_SECRET) {
        throw new AuthorizationError('SUPER_ADMIN bootstrap is disabled', undefined, 'GovernanceService');
      }
      if (!providedSecret || !timingSafeStringEqual(providedSecret, env.SUPER_ADMIN_BOOTSTRAP_SECRET)) {
        await loggingService.recordSecurityEvent({
          eventType: 'PRIVILEGE_ESCALATION_ATTEMPT',
          severity: 'CRITICAL',
          description: 'Invalid secret supplied to single SUPER_ADMIN bootstrap',
          immediate: true,
        });
        throw new AuthenticationError('Invalid bootstrap secret', undefined, 'GovernanceService');
      }

      const existingCount = await this.repo.countSuperAdmins();
      if (existingCount > 0) {
        throw new ConflictError(
          'Only one SUPER_ADMIN account is allowed and it has already been created.',
          'SINGLE_SUPER_ADMIN_VIOLATION',
          undefined,
          'GovernanceService',
        );
      }

      const passwordHash = await hashPassword(input.password);
      const user = await this.repo.createSuperAdminBootstrap({
        fullName: input.fullName,
        username: input.username,
        email: input.email,
        phoneNumber: input.phoneNumber ?? null,
        passwordHash,
      });

      await loggingService.recordAudit({
        action: 'ADMIN_BOOTSTRAPPED',
        entityType: 'user',
        entityId: user.id,
        actorId: user.id,
        actorRole: 'SUPER_ADMIN',
        status: 'success',
        critical: true,
      });

      return this.issueSession(user, false, 'bootstrap');
    });
  }

  /**
   * Generates an encrypted TOTP secret (AES-256-GCM) and hashed recovery codes
   * for SUPER_ADMIN or ADMIN.
   */
  public async setupTotp(
    actor: { id: string; role: string; onboardingStatus?: string },
  ): Promise<{ secret: string; otpauthUri: string; recoveryCodes: string[] }> {
    const decision = evaluateAbacPolicy(
      { id: actor.id, role: actor.role, onboardingStatus: actor.onboardingStatus },
      'totp:manage',
      { targetUserId: actor.id },
    );
    if (!decision.allowed) {
      throw new AuthorizationError(`TOTP setup denied: ${decision.reason}`, undefined, 'GovernanceService');
    }

    const user = await this.repo.findUserById(actor.id);
    if (!user) throw new NotFoundError('User not found', undefined, 'GovernanceService');

    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret);
    const { rawCodes, hashedCodes } = generateRecoveryCodes(8);

    await this.repo.upsertTotpFactor({
      userId: user.id,
      secretEncrypted: encrypted.secretEncrypted,
      secretIv: encrypted.secretIv,
      secretAuthTag: encrypted.secretAuthTag,
      recoveryCodesHash: hashedCodes,
    });

    await loggingService.recordAudit({
      action: 'TOTP_SETUP_STARTED',
      entityType: 'user_totp_factor',
      entityId: user.id,
      actorId: user.id,
      actorRole: user.role,
      status: 'success',
      critical: true,
    });

    return {
      secret,
      otpauthUri: buildOtpAuthUri(user.username ?? user.email, secret),
      recoveryCodes: rawCodes,
    };
  }

  /**
   * Verifies the first 6-digit TOTP code, activates TOTP MFA, marks onboarding COMPLETED,
   * and elevates the active session to `mfa_verified = true`.
   */
  public async verifyTotpSetup(
    actor: { id: string; role: string; sessionId?: string },
    code: string,
  ): Promise<{ totpEnabled: true; onboardingStatus: 'COMPLETED'; mfaVerified: true }> {
    const factor = await this.repo.findTotpFactorByUserId(actor.id);
    if (!factor) {
      throw new ValidationError('TOTP setup has not been started yet', undefined, 'GovernanceService');
    }

    const secret = decryptTotpSecret({
      secretEncrypted: factor.secretEncrypted,
      secretIv: factor.secretIv,
      secretAuthTag: factor.secretAuthTag,
    });

    const result = verifyTotpCode(secret, code, { lastUsedTimeStep: factor.lastUsedTimeStep });
    if (!result.valid || result.matchedStep === null) {
      await loggingService.recordSecurityEvent({
        eventType: 'TOTP_FAILED',
        severity: 'MEDIUM',
        description: `TOTP setup verification failed (${result.reason})`,
        actorId: actor.id,
        actorRole: actor.role,
      });
      throw new AuthenticationError('Invalid or replayed TOTP code', undefined, 'GovernanceService');
    }

    await this.repo.markTotpFactorVerified(actor.id, result.matchedStep);
    await this.repo.updateUserGovernanceState(actor.id, {
      totpEnabled: true,
      onboardingStatus: 'COMPLETED',
    });
    if (actor.sessionId) {
      await this.repo.markSessionMfaVerified(actor.sessionId);
    }

    await loggingService.recordAudit({
      action: 'TOTP_ENABLED',
      entityType: 'user_totp_factor',
      entityId: actor.id,
      actorId: actor.id,
      actorRole: actor.role,
      status: 'success',
      critical: true,
    });

    return { totpEnabled: true, onboardingStatus: 'COMPLETED', mfaVerified: true };
  }

  /**
   * Disables TOTP after verifying both current password AND a live TOTP code.
   */
  public async disableTotp(
    actor: { id: string; role: string },
    input: { password: string; code: string },
  ): Promise<{ totpEnabled: false }> {
    const user = await this.repo.findUserById(actor.id);
    if (!user || !user.passwordHash) throw new NotFoundError('User not found', undefined, 'GovernanceService');

    const pwdOk = await verifyPassword(input.password, user.passwordHash);
    if (!pwdOk) {
      throw new AuthenticationError('Invalid password', undefined, 'GovernanceService');
    }

    const factor = await this.repo.findTotpFactorByUserId(user.id);
    if (!factor || !factor.isVerified) {
      throw new ValidationError('TOTP is not currently enabled', undefined, 'GovernanceService');
    }

    const secret = decryptTotpSecret(factor);
    const check = verifyTotpCode(secret, input.code, { lastUsedTimeStep: factor.lastUsedTimeStep });
    if (!check.valid) {
      throw new AuthenticationError('Invalid TOTP code', undefined, 'GovernanceService');
    }

    await this.repo.deleteTotpFactor(user.id);
    await this.repo.updateUserGovernanceState(user.id, { totpEnabled: false });

    await loggingService.recordAudit({
      action: 'TOTP_DISABLED',
      entityType: 'user_totp_factor',
      entityId: user.id,
      actorId: user.id,
      actorRole: user.role,
      status: 'success',
      critical: true,
    });

    return { totpEnabled: false };
  }

  /**
   * Login accepting email OR username.
   * When TOTP is enabled (SUPER_ADMIN / ADMIN), returns a 5-minute opaque `challengeToken`
   * instead of full access/refresh tokens until `verifyLoginTotp` succeeds.
   */
  public async loginWithIdentifier(
    input: { identifier: string; password: string },
    meta: { ipAddress?: string | null; userAgent?: string | null; deviceLabel?: string | null } = {},
  ): Promise<
    | ({ mfaRequired: false } & IssuedSessionPayload)
    | { mfaRequired: true; challengeToken: string; expiresIn: number; role: string }
  > {
    return withAuthSpan('auth.login', { 'auth.operation': 'login_with_mfa' }, async () => {
      const user = await this.repo.findUserByIdentifier(input.identifier);
      if (!user || !user.passwordHash) {
        await verifyDummyPassword(input.password);
        recordAuthLoginMetric('failure', 'invalid_credentials');
        throw new AuthenticationError('Invalid credentials', undefined, 'GovernanceService');
      }

      if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
        throw new TooManyRequestsError('Too many failed login attempts. Try again later.', 'ACCOUNT_LOCKED');
      }

      if (user.accountStatus !== 'ACTIVE') {
        throw new AuthorizationError('Your account is not active', undefined, 'GovernanceService');
      }

      if (user.onboardingStatus === 'PENDING_CREDENTIALS') {
        throw new AuthorizationError(
          'Account onboarding incomplete. Please use your magic link to set username and password.',
          undefined,
          'GovernanceService',
        );
      }

      const pwdOk = await verifyPassword(input.password, user.passwordHash);
      if (!pwdOk) {
        const authRepo = getAuthRepository();
        const nextAttempts = user.failedLoginAttempts + 1;
        const lock = nextAttempts >= env.AUTH_MAX_FAILED_LOGIN_ATTEMPTS;
        await authRepo.recordFailedLogin(
          user.id,
          nextAttempts,
          lock ? addSecondsIso(env.AUTH_LOCKOUT_DURATION_SECONDS) : null,
          lock ? 'LOCKED' : undefined,
        );
        recordAuthLoginMetric('failure', lock ? 'account_locked' : 'invalid_credentials');
        if (lock) {
          throw new TooManyRequestsError('Too many failed login attempts. Try again later.', 'ACCOUNT_LOCKED');
        }
        throw new AuthenticationError('Invalid credentials', undefined, 'GovernanceService');
      }

      await getAuthRepository().recordSuccessfulLogin(user.id);

      // Step 2 required if TOTP is enabled
      if (user.totpEnabled) {
        const rawChallenge = generateOpaqueToken(MFA_CHALLENGE_TOKEN_PREFIX);
        await this.repo.createMfaChallenge({
          userId: user.id,
          tokenHash: hashOpaqueToken(rawChallenge),
          purpose: 'LOGIN_TOTP',
          expiresAt: addSecondsIso(env.MFA_CHALLENGE_TTL_SECONDS),
        });
        return {
          mfaRequired: true,
          challengeToken: rawChallenge,
          expiresIn: env.MFA_CHALLENGE_TTL_SECONDS,
          role: user.role,
        };
      }

      recordAuthLoginMetric('success');
      const session = await this.issueSession(user, false, 'password', meta);
      return { mfaRequired: false, ...session };
    });
  }

  /**
   * Completes 2-step MFA login using a 6-digit TOTP code OR one-time recovery code.
   */
  public async verifyLoginTotp(
    input: { challengeToken: string; code?: string; recoveryCode?: string },
    meta: { ipAddress?: string | null; userAgent?: string | null; deviceLabel?: string | null } = {},
  ): Promise<IssuedSessionPayload> {
    const challengeHash = hashOpaqueToken(input.challengeToken);
    const challenge = await this.repo.findMfaChallengeByHash(challengeHash);

    if (
      !challenge ||
      challenge.purpose !== 'LOGIN_TOTP' ||
      challenge.consumedAt ||
      new Date(challenge.expiresAt).getTime() <= Date.now()
    ) {
      throw new AuthenticationError('Invalid or expired MFA challenge token', undefined, 'GovernanceService');
    }

    if (challenge.attemptsRemaining <= 0) {
      throw new TooManyRequestsError('Maximum MFA verification attempts exceeded', 'MFA_LOCKED');
    }

    const user = await this.repo.findUserById(challenge.userId);
    const factor = await this.repo.findTotpFactorByUserId(challenge.userId);
    if (!user || !factor || !factor.isVerified) {
      throw new AuthenticationError('MFA factor is not configured', undefined, 'GovernanceService');
    }

    let verified = false;
    if (input.code) {
      const secret = decryptTotpSecret(factor);
      const res = verifyTotpCode(secret, input.code, { lastUsedTimeStep: factor.lastUsedTimeStep });
      if (res.valid && res.matchedStep !== null) {
        verified = true;
        await this.repo.updateTotpReplayStep(user.id, res.matchedStep);
      }
    } else if (input.recoveryCode) {
      const hash = hashRecoveryCode(input.recoveryCode);
      const idx = factor.recoveryCodesHash.indexOf(hash);
      if (idx !== -1) {
        verified = true;
        const remaining = factor.recoveryCodesHash.filter((_, i) => i !== idx);
        await this.repo.updateRecoveryCodes(user.id, remaining);
      }
    }

    if (!verified) {
      await this.repo.decrementMfaChallengeAttempts(challenge.id, challenge.attemptsRemaining - 1);
      await loggingService.recordSecurityEvent({
        eventType: 'TOTP_FAILED',
        severity: 'HIGH',
        description: 'Failed TOTP/recovery code during MFA login',
        actorId: user.id,
        actorRole: user.role,
        immediate: true,
      });
      throw new AuthenticationError('Invalid TOTP or recovery code', undefined, 'GovernanceService');
    }

    await this.repo.consumeMfaChallenge(challenge.id);
    recordAuthLoginMetric('success');
    await loggingService.recordAudit({
      action: 'TOTP_VERIFIED',
      entityType: 'user',
      entityId: user.id,
      actorId: user.id,
      actorRole: user.role,
      status: 'success',
      critical: true,
    });

    return this.issueSession(user, true, 'password+totp', meta);
  }

  /**
   * SUPER_ADMIN creates a passwordless Magic Link to onboard a new ADMIN.
   * No initial password is set by SUPER_ADMIN.
   */
  public async inviteAdminWithMagicLink(
    actor: { id: string; role: string; mfaVerified?: boolean; onboardingStatus?: string },
    input: { email: string; fullName: string; storeName?: string },
  ): Promise<{
    onboardingId: string;
    adminUserId: string;
    email: string;
    storeId: string | null;
    expiresAt: string;
    magicLinkUrl?: string;
    token?: string;
  }> {
    const decision = evaluateAbacPolicy(
      {
        id: actor.id,
        role: actor.role,
        mfaVerified: actor.mfaVerified,
        onboardingStatus: actor.onboardingStatus,
      },
      'admin:onboard',
      { targetRole: 'ADMIN' },
    );
    if (!decision.allowed) {
      recordAuthorizationFailureMetric(decision.reason, actor.role);
      throw new AuthorizationError(`Admin onboarding denied: ${decision.reason}`, undefined, 'GovernanceService');
    }

    const adminUser = await this.repo.createPendingAdminUser({
      fullName: input.fullName,
      email: input.email.trim().toLowerCase(),
      invitedByUserId: actor.id,
    });

    let assignedStoreId: string | null = null;
    if (input.storeName) {
      const store = await getCatalogRepository().createStore({
        ownerUserId: adminUser.id,
        name: input.storeName,
        slug: `${input.storeName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${crypto.randomBytes(2).toString('hex')}`,
        description: `Store owned by ${input.fullName}`,
      });
      assignedStoreId = store.id;
    }

    const rawToken = generateOpaqueToken(MAGIC_LINK_TOKEN_PREFIX);
    const expiresAt = addSecondsIso(env.ADMIN_MAGIC_LINK_TTL_SECONDS);

    const link = await this.repo.createOnboardingLink({
      invitedByUserId: actor.id,
      targetUserId: adminUser.id,
      email: adminUser.email,
      assignedStoreName: input.storeName ?? null,
      assignedStoreId,
      tokenHash: hashOpaqueToken(rawToken),
      expiresAt,
    });

    const magicLinkUrl = `${env.ADMIN_ONBOARDING_URL_BASE}?token=${encodeURIComponent(rawToken)}`;
    await getMailerAdapter().send({
      to: adminUser.email,
      subject: 'Your Sofiya Bangles Admin Onboarding Magic Link',
      purpose: 'admin_magic_link',
      linkUrl: magicLinkUrl,
    });

    await loggingService.recordAudit({
      action: 'ADMIN_MAGIC_LINK_CREATED',
      entityType: 'admin_onboarding_link',
      entityId: link.id,
      actorId: actor.id,
      actorRole: actor.role,
      status: 'success',
      critical: true,
      metadata: { targetAdminId: adminUser.id, storeId: assignedStoreId },
    });

    const expose =
      env.AUTH_EXPOSE_MAGIC_LINK_IN_RESPONSE &&
      (env.NODE_ENV === 'development' || env.NODE_ENV === 'test');

    return {
      onboardingId: link.id,
      adminUserId: adminUser.id,
      email: adminUser.email,
      storeId: assignedStoreId,
      expiresAt,
      ...(expose ? { magicLinkUrl, token: rawToken } : {}),
    };
  }

  /**
   * Verifies a magic link token before showing the Admin credentials page (username + password).
   */
  public async verifyAdminMagicLink(rawToken: string): Promise<{
    valid: true;
    email: string;
    storeName: string | null;
    expiresAt: string;
  }> {
    const link = await this.repo.findOnboardingLinkByHash(hashOpaqueToken(rawToken));
    if (
      !link ||
      link.usedAt ||
      link.revokedAt ||
      new Date(link.expiresAt).getTime() <= Date.now()
    ) {
      throw new ValidationError('Invalid, expired, or already used magic link', undefined, 'GovernanceService');
    }

    return {
      valid: true,
      email: link.email,
      storeName: link.assignedStoreName,
      expiresAt: link.expiresAt,
    };
  }

  /**
   * Credentials setup page submission: ADMIN sets their own username + password.
   * Atomically consumes the magic link, transitions user to `PENDING_TOTP`,
   * and returns a setup session so they can immediately enroll TOTP MFA.
   */
  public async completeAdminOnboarding(input: {
    token: string;
    username: string;
    password: string;
    phoneNumber?: string;
  }): Promise<IssuedSessionPayload> {
    const normalizedUsername = input.username.trim().toLowerCase();
    const taken = await this.repo.findUserByUsername(normalizedUsername);
    if (taken) {
      throw new ConflictError('Username is already taken', 'USERNAME_ALREADY_EXISTS', undefined, 'GovernanceService');
    }

    const passwordHash = await hashPassword(input.password);
    const result = await this.repo.completeAdminOnboardingAtomic({
      tokenHash: hashOpaqueToken(input.token),
      username: normalizedUsername,
      passwordHash,
      phoneNumber: input.phoneNumber ?? null,
    });

    if (result.status !== 'COMPLETED' || !result.userId) {
      throw new ValidationError(
        'Invalid, expired, or already used magic link',
        undefined,
        'GovernanceService',
      );
    }

    const user = await this.repo.findUserById(result.userId);
    if (!user) throw new NotFoundError('Admin user not found', undefined, 'GovernanceService');

    await loggingService.recordAudit({
      action: 'ADMIN_ONBOARDING_COMPLETED',
      entityType: 'user',
      entityId: user.id,
      actorId: user.id,
      actorRole: user.role,
      status: 'success',
      critical: true,
    });

    return this.issueSession(user, false, 'magic_link');
  }

  public async listAdmins(actor: { id: string; role: string; mfaVerified?: boolean }): Promise<SafeAdminSummaryDTO[]> {
    const decision = evaluateAbacPolicy(
      { id: actor.id, role: actor.role, mfaVerified: actor.mfaVerified },
      'admin:manage',
    );
    if (!decision.allowed) {
      throw new AuthorizationError(`Access denied: ${decision.reason}`, undefined, 'GovernanceService');
    }
    const admins = await this.repo.listAdmins();
    return admins.map(toSafeAdminSummary);
  }

  public async updateAdminStatus(
    actor: { id: string; role: string; mfaVerified?: boolean },
    targetAdminId: string,
    accountStatus: AccountStatus,
  ): Promise<SafeAdminSummaryDTO> {
    const target = await this.repo.findUserById(targetAdminId);
    if (!target) throw new NotFoundError('Admin account not found', undefined, 'GovernanceService');

    const decision = evaluateAbacPolicy(
      { id: actor.id, role: actor.role, mfaVerified: actor.mfaVerified },
      'admin:manage',
      { targetRole: target.role, targetUserId: target.id },
    );
    if (!decision.allowed) {
      throw new AuthorizationError(`Access denied: ${decision.reason}`, undefined, 'GovernanceService');
    }

    const updated = await this.repo.updateUserGovernanceState(targetAdminId, { accountStatus });
    if (accountStatus !== 'ACTIVE') {
      await getAuthRepository().revokeAllUserSessions(targetAdminId, `admin_${accountStatus.toLowerCase()}`);
    }

    await loggingService.recordAudit({
      action: 'USER_STATUS_UPDATED',
      entityType: 'user',
      entityId: targetAdminId,
      actorId: actor.id,
      actorRole: actor.role,
      status: 'success',
      critical: true,
      changeSet: { before: target.accountStatus, after: accountStatus },
    });

    return toSafeAdminSummary(updated);
  }
}

export const governanceService = new GovernanceService();
// Keep catalogService referenced for clean module bundling where needed
export { catalogService };
