import { getSupabaseAdminClient } from '../../config/supabase.js';
import { ConflictError, DatabaseError } from '../../logging/index.js';
import type { AccountStatus, AuthRole, OnboardingStatus } from './auth.constants.js';
import { withAuthDbSpan } from './auth.telemetry.js';
import type {
  AdminOnboardingLinkEntity,
  CompleteOnboardingRpcResult,
  GovernedUserProfile,
  MfaChallengeEntity,
  TotpFactorEntity,
} from './governance.types.js';

export interface GovernanceRepository {
  findUserByIdentifier(identifier: string): Promise<GovernedUserProfile | null>;
  findUserById(userId: string): Promise<GovernedUserProfile | null>;
  findUserByUsername(username: string): Promise<GovernedUserProfile | null>;
  createPendingAdminUser(params: {
    fullName: string;
    email: string;
    invitedByUserId: string;
  }): Promise<GovernedUserProfile>;
  createSuperAdminBootstrap(params: {
    fullName: string;
    username: string;
    email: string;
    phoneNumber?: string | null;
    passwordHash: string;
  }): Promise<GovernedUserProfile>;
  countSuperAdmins(): Promise<number>;
  updateUserGovernanceState(
    userId: string,
    patch: {
      totpEnabled?: boolean;
      onboardingStatus?: OnboardingStatus;
      accountStatus?: AccountStatus;
      username?: string;
    },
  ): Promise<GovernedUserProfile>;
  listAdmins(): Promise<GovernedUserProfile[]>;

  // TOTP factors
  upsertTotpFactor(params: {
    userId: string;
    secretEncrypted: string;
    secretIv: string;
    secretAuthTag: string;
    recoveryCodesHash: string[];
  }): Promise<TotpFactorEntity>;
  findTotpFactorByUserId(userId: string): Promise<TotpFactorEntity | null>;
  markTotpFactorVerified(userId: string, matchedStep: number): Promise<void>;
  updateTotpReplayStep(userId: string, matchedStep: number): Promise<void>;
  updateRecoveryCodes(userId: string, remainingHashes: string[]): Promise<void>;
  deleteTotpFactor(userId: string): Promise<void>;

  // MFA challenges
  createMfaChallenge(params: {
    userId: string;
    tokenHash: string;
    purpose: 'LOGIN_TOTP' | 'TOTP_ENROLL';
    expiresAt: string;
  }): Promise<MfaChallengeEntity>;
  findMfaChallengeByHash(tokenHash: string): Promise<MfaChallengeEntity | null>;
  decrementMfaChallengeAttempts(challengeId: string, remaining: number): Promise<void>;
  consumeMfaChallenge(challengeId: string): Promise<void>;

  // Magic-link onboarding
  createOnboardingLink(params: {
    invitedByUserId: string;
    targetUserId: string;
    email: string;
    assignedStoreName: string | null;
    assignedStoreId: string | null;
    tokenHash: string;
    expiresAt: string;
  }): Promise<AdminOnboardingLinkEntity>;
  findOnboardingLinkByHash(tokenHash: string): Promise<AdminOnboardingLinkEntity | null>;
  completeAdminOnboardingAtomic(params: {
    tokenHash: string;
    username: string;
    passwordHash: string;
    phoneNumber?: string | null;
  }): Promise<CompleteOnboardingRpcResult>;

  // Session MFA tracking
  createMfaAwareSession(params: {
    userId: string;
    mfaVerified: boolean;
    authMethod: 'password' | 'password+totp' | 'magic_link' | 'bootstrap';
    ipAddress: string | null;
    userAgent: string | null;
    deviceLabel: string | null;
    sessionExpiresAt: string;
    accessTokenHash: string;
    accessTokenExpiresAt: string;
    refreshTokenHash: string;
    refreshTokenExpiresAt: string;
    tokenFamilyId: string;
  }): Promise<{ sessionId: string }>;
  markSessionMfaVerified(sessionId: string): Promise<void>;
  isSessionMfaVerified(sessionId: string): Promise<boolean>;
}

function requireClient() {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new DatabaseError('Database service is not configured', undefined, 'GovernanceRepository');
  }
  return client;
}

function mapUser(row: Record<string, unknown>): GovernedUserProfile {
  return {
    id: String(row.id),
    fullName: String(row.full_name),
    username: row.username ? String(row.username) : null,
    email: String(row.email),
    phoneNumber: row.phone_number ? String(row.phone_number) : null,
    passwordHash: row.password_hash ? String(row.password_hash) : null,
    role: String(row.role) as AuthRole,
    createdByUserId: row.created_by_user_id ? String(row.created_by_user_id) : null,
    accountStatus: String(row.account_status) as AccountStatus,
    onboardingStatus: (row.onboarding_status ? String(row.onboarding_status) : 'COMPLETED') as OnboardingStatus,
    totpEnabled: Boolean(row.totp_enabled),
    emailVerified: Boolean(row.email_verified),
    failedLoginAttempts: Number(row.failed_login_attempts ?? 0),
    lockedUntil: row.locked_until ? String(row.locked_until) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapTotp(row: Record<string, unknown>): TotpFactorEntity {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    secretEncrypted: String(row.secret_encrypted),
    secretIv: String(row.secret_iv),
    secretAuthTag: String(row.secret_auth_tag),
    isVerified: Boolean(row.is_verified),
    lastUsedTimeStep: row.last_used_time_step !== null && row.last_used_time_step !== undefined
      ? Number(row.last_used_time_step)
      : null,
    recoveryCodesHash: Array.isArray(row.recovery_codes_hash) ? (row.recovery_codes_hash as string[]) : [],
    verifiedAt: row.verified_at ? String(row.verified_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapChallenge(row: Record<string, unknown>): MfaChallengeEntity {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    tokenHash: String(row.token_hash),
    purpose: String(row.purpose) as 'LOGIN_TOTP' | 'TOTP_ENROLL',
    attemptsRemaining: Number(row.attempts_remaining ?? 0),
    expiresAt: String(row.expires_at),
    consumedAt: row.consumed_at ? String(row.consumed_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapOnboarding(row: Record<string, unknown>): AdminOnboardingLinkEntity {
  return {
    id: String(row.id),
    invitedByUserId: String(row.invited_by_user_id),
    targetUserId: String(row.target_user_id),
    email: String(row.email),
    assignedStoreName: row.assigned_store_name ? String(row.assigned_store_name) : null,
    assignedStoreId: row.assigned_store_id ? String(row.assigned_store_id) : null,
    tokenHash: String(row.token_hash),
    expiresAt: String(row.expires_at),
    usedAt: row.used_at ? String(row.used_at) : null,
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    createdAt: String(row.created_at),
  };
}

export class SupabaseGovernanceRepository implements GovernanceRepository {
  async findUserByIdentifier(identifier: string): Promise<GovernedUserProfile | null> {
    const normalized = identifier.trim().toLowerCase();
    return withAuthDbSpan('select', 'users', async () => {
      const client = requireClient();
      const col = normalized.includes('@') ? 'email' : 'username';
      const { data, error } = await client.from('users').select('*').eq(col, normalized).maybeSingle();
      if (error) throw new DatabaseError('Failed to fetch user', error, 'GovernanceRepository');
      return data ? mapUser(data as Record<string, unknown>) : null;
    });
  }

  async findUserById(userId: string): Promise<GovernedUserProfile | null> {
    return withAuthDbSpan('select', 'users', async () => {
      const client = requireClient();
      const { data, error } = await client.from('users').select('*').eq('id', userId).maybeSingle();
      if (error) throw new DatabaseError('Failed to fetch user', error, 'GovernanceRepository');
      return data ? mapUser(data as Record<string, unknown>) : null;
    });
  }

  async findUserByUsername(username: string): Promise<GovernedUserProfile | null> {
    const normalized = username.trim().toLowerCase();
    return withAuthDbSpan('select', 'users', async () => {
      const client = requireClient();
      const { data, error } = await client.from('users').select('*').eq('username', normalized).maybeSingle();
      if (error) throw new DatabaseError('Failed to check username', error, 'GovernanceRepository');
      return data ? mapUser(data as Record<string, unknown>) : null;
    });
  }

  private async getRoleId(role: AuthRole): Promise<string> {
    const client = requireClient();
    const { data, error } = await client.from('roles').select('id').eq('name', role).single();
    if (error || !data) throw new DatabaseError(`Role ${role} is not seeded`, error, 'GovernanceRepository');
    return String(data.id);
  }

  async createPendingAdminUser(params: {
    fullName: string;
    email: string;
    invitedByUserId: string;
  }): Promise<GovernedUserProfile> {
    const roleId = await this.getRoleId('ADMIN');
    return withAuthDbSpan('insert', 'users', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('users')
        .insert({
          full_name: params.fullName,
          email: params.email,
          role_id: roleId,
          role: 'ADMIN',
          created_by_user_id: params.invitedByUserId,
          account_status: 'ACTIVE',
          onboarding_status: 'PENDING_CREDENTIALS',
          password_hash: null,
          phone_number: null,
          totp_enabled: false,
          email_verified: false,
        })
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          throw new ConflictError('An account with this email already exists', 'EMAIL_ALREADY_EXISTS');
        }
        throw new DatabaseError('Failed to create pending admin user', error, 'GovernanceRepository');
      }
      return mapUser(data as Record<string, unknown>);
    });
  }

  async createSuperAdminBootstrap(params: {
    fullName: string;
    username: string;
    email: string;
    phoneNumber?: string | null;
    passwordHash: string;
  }): Promise<GovernedUserProfile> {
    const roleId = await this.getRoleId('SUPER_ADMIN');
    return withAuthDbSpan('insert', 'users', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('users')
        .insert({
          full_name: params.fullName,
          username: params.username.trim().toLowerCase(),
          email: params.email,
          phone_number: params.phoneNumber ?? null,
          password_hash: params.passwordHash,
          role_id: roleId,
          role: 'SUPER_ADMIN',
          account_status: 'ACTIVE',
          onboarding_status: 'PENDING_TOTP',
          totp_enabled: false,
          email_verified: true,
        })
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          const msg = (error.message ?? '').toLowerCase();
          if (msg.includes('super_admin')) {
            throw new ConflictError('Only one SUPER_ADMIN account is allowed', 'SINGLE_SUPER_ADMIN_VIOLATION');
          }
          throw new ConflictError('Email, username, or phone already exists', 'CONFLICT');
        }
        throw new DatabaseError('Failed to bootstrap SUPER_ADMIN', error, 'GovernanceRepository');
      }
      return mapUser(data as Record<string, unknown>);
    });
  }

  async countSuperAdmins(): Promise<number> {
    return withAuthDbSpan('count', 'users', async () => {
      const client = requireClient();
      const { count, error } = await client
        .from('users')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'SUPER_ADMIN');
      if (error) throw new DatabaseError('Failed to count SUPER_ADMINs', error, 'GovernanceRepository');
      return count ?? 0;
    });
  }

  async updateUserGovernanceState(
    userId: string,
    patch: {
      totpEnabled?: boolean;
      onboardingStatus?: OnboardingStatus;
      accountStatus?: AccountStatus;
      username?: string;
    },
  ): Promise<GovernedUserProfile> {
    return withAuthDbSpan('update', 'users', async () => {
      const client = requireClient();
      const update: Record<string, unknown> = {};
      if (patch.totpEnabled !== undefined) update.totp_enabled = patch.totpEnabled;
      if (patch.onboardingStatus !== undefined) update.onboarding_status = patch.onboardingStatus;
      if (patch.accountStatus !== undefined) update.account_status = patch.accountStatus;
      if (patch.username !== undefined) update.username = patch.username.trim().toLowerCase();

      const { data, error } = await client.from('users').update(update).eq('id', userId).select('*').single();
      if (error) throw new DatabaseError('Failed to update user state', error, 'GovernanceRepository');
      return mapUser(data as Record<string, unknown>);
    });
  }

  async listAdmins(): Promise<GovernedUserProfile[]> {
    return withAuthDbSpan('select', 'users', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('users')
        .select('*')
        .eq('role', 'ADMIN')
        .order('created_at', { ascending: false });
      if (error) throw new DatabaseError('Failed to list admins', error, 'GovernanceRepository');
      return (data ?? []).map((row) => mapUser(row as Record<string, unknown>));
    });
  }

  async upsertTotpFactor(params: {
    userId: string;
    secretEncrypted: string;
    secretIv: string;
    secretAuthTag: string;
    recoveryCodesHash: string[];
  }): Promise<TotpFactorEntity> {
    return withAuthDbSpan('upsert', 'user_totp_factors', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('user_totp_factors')
        .upsert(
          {
            user_id: params.userId,
            secret_encrypted: params.secretEncrypted,
            secret_iv: params.secretIv,
            secret_auth_tag: params.secretAuthTag,
            recovery_codes_hash: params.recoveryCodesHash,
            is_verified: false,
            last_used_time_step: null,
            verified_at: null,
          },
          { onConflict: 'user_id' },
        )
        .select('*')
        .single();
      if (error) throw new DatabaseError('Failed to save TOTP factor', error, 'GovernanceRepository');
      return mapTotp(data as Record<string, unknown>);
    });
  }

  async findTotpFactorByUserId(userId: string): Promise<TotpFactorEntity | null> {
    return withAuthDbSpan('select', 'user_totp_factors', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('user_totp_factors')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) throw new DatabaseError('Failed to fetch TOTP factor', error, 'GovernanceRepository');
      return data ? mapTotp(data as Record<string, unknown>) : null;
    });
  }

  async markTotpFactorVerified(userId: string, matchedStep: number): Promise<void> {
    return withAuthDbSpan('update', 'user_totp_factors', async () => {
      const client = requireClient();
      const { error } = await client
        .from('user_totp_factors')
        .update({ is_verified: true, last_used_time_step: matchedStep, verified_at: new Date().toISOString() })
        .eq('user_id', userId);
      if (error) throw new DatabaseError('Failed to verify TOTP factor', error, 'GovernanceRepository');
    });
  }

  async updateTotpReplayStep(userId: string, matchedStep: number): Promise<void> {
    return withAuthDbSpan('update', 'user_totp_factors', async () => {
      const client = requireClient();
      const { error } = await client
        .from('user_totp_factors')
        .update({ last_used_time_step: matchedStep })
        .eq('user_id', userId);
      if (error) throw new DatabaseError('Failed to update TOTP replay counter', error, 'GovernanceRepository');
    });
  }

  async updateRecoveryCodes(userId: string, remainingHashes: string[]): Promise<void> {
    return withAuthDbSpan('update', 'user_totp_factors', async () => {
      const client = requireClient();
      const { error } = await client
        .from('user_totp_factors')
        .update({ recovery_codes_hash: remainingHashes })
        .eq('user_id', userId);
      if (error) throw new DatabaseError('Failed to update recovery codes', error, 'GovernanceRepository');
    });
  }

  async deleteTotpFactor(userId: string): Promise<void> {
    return withAuthDbSpan('delete', 'user_totp_factors', async () => {
      const client = requireClient();
      const { error } = await client.from('user_totp_factors').delete().eq('user_id', userId);
      if (error) throw new DatabaseError('Failed to delete TOTP factor', error, 'GovernanceRepository');
    });
  }

  async createMfaChallenge(params: {
    userId: string;
    tokenHash: string;
    purpose: 'LOGIN_TOTP' | 'TOTP_ENROLL';
    expiresAt: string;
  }): Promise<MfaChallengeEntity> {
    return withAuthDbSpan('insert', 'mfa_challenges', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('mfa_challenges')
        .insert({
          user_id: params.userId,
          token_hash: params.tokenHash,
          purpose: params.purpose,
          attempts_remaining: 5,
          expires_at: params.expiresAt,
        })
        .select('*')
        .single();
      if (error) throw new DatabaseError('Failed to create MFA challenge', error, 'GovernanceRepository');
      return mapChallenge(data as Record<string, unknown>);
    });
  }

  async findMfaChallengeByHash(tokenHash: string): Promise<MfaChallengeEntity | null> {
    return withAuthDbSpan('select', 'mfa_challenges', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('mfa_challenges')
        .select('*')
        .eq('token_hash', tokenHash)
        .maybeSingle();
      if (error) throw new DatabaseError('Failed to look up MFA challenge', error, 'GovernanceRepository');
      return data ? mapChallenge(data as Record<string, unknown>) : null;
    });
  }

  async decrementMfaChallengeAttempts(challengeId: string, remaining: number): Promise<void> {
    return withAuthDbSpan('update', 'mfa_challenges', async () => {
      const client = requireClient();
      await client.from('mfa_challenges').update({ attempts_remaining: remaining }).eq('id', challengeId);
    });
  }

  async consumeMfaChallenge(challengeId: string): Promise<void> {
    return withAuthDbSpan('update', 'mfa_challenges', async () => {
      const client = requireClient();
      await client.from('mfa_challenges').update({ consumed_at: new Date().toISOString() }).eq('id', challengeId);
    });
  }

  async createOnboardingLink(params: {
    invitedByUserId: string;
    targetUserId: string;
    email: string;
    assignedStoreName: string | null;
    assignedStoreId: string | null;
    tokenHash: string;
    expiresAt: string;
  }): Promise<AdminOnboardingLinkEntity> {
    return withAuthDbSpan('insert', 'admin_onboarding_links', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('admin_onboarding_links')
        .insert({
          invited_by_user_id: params.invitedByUserId,
          target_user_id: params.targetUserId,
          email: params.email,
          assigned_store_name: params.assignedStoreName,
          assigned_store_id: params.assignedStoreId,
          token_hash: params.tokenHash,
          expires_at: params.expiresAt,
        })
        .select('*')
        .single();
      if (error) throw new DatabaseError('Failed to create magic link', error, 'GovernanceRepository');
      return mapOnboarding(data as Record<string, unknown>);
    });
  }

  async findOnboardingLinkByHash(tokenHash: string): Promise<AdminOnboardingLinkEntity | null> {
    return withAuthDbSpan('select', 'admin_onboarding_links', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('admin_onboarding_links')
        .select('*')
        .eq('token_hash', tokenHash)
        .maybeSingle();
      if (error) throw new DatabaseError('Failed to look up magic link', error, 'GovernanceRepository');
      return data ? mapOnboarding(data as Record<string, unknown>) : null;
    });
  }

  async completeAdminOnboardingAtomic(params: {
    tokenHash: string;
    username: string;
    passwordHash: string;
    phoneNumber?: string | null;
  }): Promise<CompleteOnboardingRpcResult> {
    return withAuthDbSpan('rpc', 'auth_complete_admin_onboarding', async () => {
      const client = requireClient();
      const { data, error } = await client.rpc('auth_complete_admin_onboarding', {
        p_token_hash: params.tokenHash,
        p_username: params.username.trim().toLowerCase(),
        p_password_hash: params.passwordHash,
        p_phone_number: params.phoneNumber ?? null,
      });
      if (error || !data) {
        if (error?.code === '23505') {
          throw new ConflictError('Username or phone number already exists', 'CONFLICT');
        }
        throw new DatabaseError('Failed to complete admin onboarding', error, 'GovernanceRepository');
      }
      const p = data as Record<string, unknown>;
      return {
        status: String(p.status) as CompleteOnboardingRpcResult['status'],
        ...(p.user_id ? { userId: String(p.user_id) } : {}),
        ...(p.email ? { email: String(p.email) } : {}),
        ...(p.username ? { username: String(p.username) } : {}),
        ...(p.role ? { role: String(p.role) as AuthRole } : {}),
        ...(p.onboarding_status ? { onboardingStatus: String(p.onboarding_status) as OnboardingStatus } : {}),
      };
    });
  }

  async createMfaAwareSession(params: {
    userId: string;
    mfaVerified: boolean;
    authMethod: 'password' | 'password+totp' | 'magic_link' | 'bootstrap';
    ipAddress: string | null;
    userAgent: string | null;
    deviceLabel: string | null;
    sessionExpiresAt: string;
    accessTokenHash: string;
    accessTokenExpiresAt: string;
    refreshTokenHash: string;
    refreshTokenExpiresAt: string;
    tokenFamilyId: string;
  }): Promise<{ sessionId: string }> {
    return withAuthDbSpan('insert', 'user_sessions', async () => {
      const client = requireClient();
      const { data: sessionRow, error: sErr } = await client
        .from('user_sessions')
        .insert({
          user_id: params.userId,
          session_status: 'ACTIVE',
          mfa_verified: params.mfaVerified,
          mfa_verified_at: params.mfaVerified ? new Date().toISOString() : null,
          auth_method: params.authMethod,
          ip_address: params.ipAddress,
          user_agent: params.userAgent,
          device_label: params.deviceLabel,
          expires_at: params.sessionExpiresAt,
        })
        .select('id')
        .single();
      if (sErr || !sessionRow) throw new DatabaseError('Failed to create session', sErr, 'GovernanceRepository');

      const sessionId = String(sessionRow.id);
      const { error: atErr } = await client.from('access_tokens').insert({
        user_id: params.userId,
        session_id: sessionId,
        token_hash: params.accessTokenHash,
        expires_at: params.accessTokenExpiresAt,
      });
      if (atErr) {
        await client.from('user_sessions').delete().eq('id', sessionId);
        throw new DatabaseError('Failed to persist access token', atErr, 'GovernanceRepository');
      }

      const { error: rtErr } = await client.from('refresh_tokens').insert({
        user_id: params.userId,
        session_id: sessionId,
        token_hash: params.refreshTokenHash,
        token_family_id: params.tokenFamilyId,
        expires_at: params.refreshTokenExpiresAt,
      });
      if (rtErr) {
        await client.from('user_sessions').delete().eq('id', sessionId);
        throw new DatabaseError('Failed to persist refresh token', rtErr, 'GovernanceRepository');
      }

      return { sessionId };
    });
  }

  async markSessionMfaVerified(sessionId: string): Promise<void> {
    return withAuthDbSpan('update', 'user_sessions', async () => {
      const client = requireClient();
      await client
        .from('user_sessions')
        .update({ mfa_verified: true, mfa_verified_at: new Date().toISOString(), auth_method: 'password+totp' })
        .eq('id', sessionId);
    });
  }

  async isSessionMfaVerified(sessionId: string): Promise<boolean> {
    return withAuthDbSpan('select', 'user_sessions', async () => {
      const client = requireClient();
      const { data } = await client
        .from('user_sessions')
        .select('mfa_verified')
        .eq('id', sessionId)
        .maybeSingle();
      return Boolean((data as { mfa_verified?: boolean } | null)?.mfa_verified);
    });
  }
}

const defaultGovernanceRepo = new SupabaseGovernanceRepository();
let activeGovernanceRepo: GovernanceRepository = defaultGovernanceRepo;

export function getGovernanceRepository(): GovernanceRepository {
  return activeGovernanceRepo;
}

export function setGovernanceRepository(repo: GovernanceRepository | null): void {
  activeGovernanceRepo = repo ?? defaultGovernanceRepo;
}
