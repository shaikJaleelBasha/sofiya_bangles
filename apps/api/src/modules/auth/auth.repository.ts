import { getSupabaseAdminClient } from '../../config/supabase.js';
import { ConflictError, DatabaseError } from '../../logging/index.js';
import {
  getPermissionsForRole,
  type AccountStatus,
  type AuthPermission,
  type AuthRole,
  type PrivilegedRole,
  type SessionStatus,
} from './auth.constants.js';
import { withAuthDbSpan } from './auth.telemetry.js';
import {
  toSafeUserDTO,
  type AdminInvitationEntity,
  type ConsumePasswordResetResult,
  type ListUsersFilters,
  type PaginatedUsersResult,
  type RevokeAllSessionsResult,
  type RevokeSessionResult,
  type RotateRefreshResult,
  type UserEntity,
  type UserSessionEntity,
  type ValidatedAccessTokenContext,
} from './auth.types.js';

export interface CreateUserParams {
  fullName: string;
  email: string;
  phoneNumber: string;
  passwordHash: string;
  role: AuthRole;
  accountStatus?: AccountStatus;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

export interface CreateSessionWithTokensParams {
  userId: string;
  sessionExpiresAt: string;
  ipAddress: string | null;
  userAgent: string | null;
  deviceLabel: string | null;
  accessTokenHash: string;
  accessTokenExpiresAt: string;
  refreshTokenHash: string;
  refreshTokenExpiresAt: string;
  tokenFamilyId: string;
}

export interface CreatedSessionResult {
  session: UserSessionEntity;
  accessTokenId: string;
  refreshTokenId: string;
}

export interface RotateRefreshTokenParams {
  currentTokenHash: string;
  newAccessTokenHash: string;
  newAccessTokenExpiresAt: string;
  newRefreshTokenHash: string;
  newRefreshTokenExpiresAt: string;
}

export interface AuthRepository {
  findRoleIdByName(role: AuthRole): Promise<string | null>;
  getPermissionsByRole(role: AuthRole): Promise<AuthPermission[]>;
  getSellerStoreIds(userId: string): Promise<string[]>;
  createUser(params: CreateUserParams): Promise<UserEntity>;
  findUserByEmail(email: string): Promise<UserEntity | null>;
  findUserByPhone(phoneNumber: string): Promise<UserEntity | null>;
  findUserById(userId: string): Promise<UserEntity | null>;
  countUsersByRole(role: AuthRole): Promise<number>;
  updateUserProfile(
    userId: string,
    updates: { fullName?: string; phoneNumber?: string },
  ): Promise<UserEntity>;
  updateUserPassword(userId: string, passwordHash: string): Promise<void>;
  updateUserRole(userId: string, role: AuthRole): Promise<UserEntity>;
  updateUserAccountStatus(userId: string, accountStatus: AccountStatus): Promise<UserEntity>;
  recordFailedLogin(
    userId: string,
    failedAttempts: number,
    lockedUntil: string | null,
    accountStatus?: AccountStatus,
  ): Promise<void>;
  recordSuccessfulLogin(userId: string): Promise<void>;
  listUsers(filters: ListUsersFilters): Promise<PaginatedUsersResult>;

  createSessionWithTokens(params: CreateSessionWithTokensParams): Promise<CreatedSessionResult>;
  validateAccessToken(tokenHash: string): Promise<ValidatedAccessTokenContext | null>;
  touchSessionActivity(sessionId: string): Promise<void>;
  listUserSessions(userId: string): Promise<UserSessionEntity[]>;
  findSessionById(sessionId: string): Promise<UserSessionEntity | null>;
  revokeSession(sessionId: string, reason: string): Promise<RevokeSessionResult>;
  revokeAllUserSessions(userId: string, reason: string): Promise<RevokeAllSessionsResult>;
  rotateRefreshToken(params: RotateRefreshTokenParams): Promise<RotateRefreshResult>;

  createPasswordResetToken(params: {
    userId: string;
    tokenHash: string;
    expiresAt: string;
  }): Promise<void>;
  consumePasswordResetToken(
    tokenHash: string,
    newPasswordHash: string,
  ): Promise<ConsumePasswordResetResult>;

  createAdminInvitation(params: {
    email: string;
    role: PrivilegedRole;
    tokenHash: string;
    invitedBy: string | null;
    expiresAt: string;
  }): Promise<AdminInvitationEntity>;
  findAdminInvitationByHash(tokenHash: string): Promise<AdminInvitationEntity | null>;
  markAdminInvitationAccepted(invitationId: string): Promise<void>;
}

function mapUserRow(row: Record<string, unknown>): UserEntity {
  return {
    id: String(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    phoneNumber: String(row.phone_number),
    passwordHash: String(row.password_hash ?? ''),
    roleId: String(row.role_id ?? ''),
    role: String(row.role) as AuthRole,
    accountStatus: String(row.account_status) as AccountStatus,
    emailVerified: Boolean(row.email_verified),
    emailVerifiedAt: row.email_verified_at ? String(row.email_verified_at) : null,
    phoneVerified: Boolean(row.phone_verified),
    phoneVerifiedAt: row.phone_verified_at ? String(row.phone_verified_at) : null,
    failedLoginAttempts: Number(row.failed_login_attempts ?? 0),
    lockedUntil: row.locked_until ? String(row.locked_until) : null,
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : null,
    passwordChangedAt: row.password_changed_at ? String(row.password_changed_at) : String(row.created_at),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapSessionRow(row: Record<string, unknown>): UserSessionEntity {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    sessionStatus: String(row.session_status) as SessionStatus,
    ipAddress: row.ip_address ? String(row.ip_address) : null,
    userAgent: row.user_agent ? String(row.user_agent) : null,
    deviceLabel: row.device_label ? String(row.device_label) : null,
    createdAt: String(row.created_at),
    lastActivityAt: String(row.last_activity_at),
    expiresAt: String(row.expires_at),
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    revocationReason: row.revocation_reason ? String(row.revocation_reason) : null,
  };
}

function mapInvitationRow(row: Record<string, unknown>): AdminInvitationEntity {
  return {
    id: String(row.id),
    email: String(row.email),
    role: String(row.role) as PrivilegedRole,
    tokenHash: String(row.token_hash),
    invitedBy: row.invited_by ? String(row.invited_by) : null,
    expiresAt: String(row.expires_at),
    acceptedAt: row.accepted_at ? String(row.accepted_at) : null,
    revokedAt: row.revoked_at ? String(row.revoked_at) : null,
    createdAt: String(row.created_at),
  };
}

function handlePgUniqueViolation(error: { code?: string; message?: string }): never {
  const msg = (error.message ?? '').toLowerCase();
  if (error.code === '23505') {
    if (msg.includes('phone')) {
      throw new ConflictError(
        'An account with this phone number already exists',
        'PHONE_ALREADY_EXISTS',
        undefined,
        'AuthRepository',
      );
    }
    if (msg.includes('email')) {
      throw new ConflictError(
        'An account with this email address already exists',
        'EMAIL_ALREADY_EXISTS',
        undefined,
        'AuthRepository',
      );
    }
    throw new ConflictError('A unique constraint conflict occurred', 'CONFLICT', undefined, 'AuthRepository');
  }
  throw new DatabaseError('Authentication database operation failed', error, 'AuthRepository');
}

function requireClient() {
  const client = getSupabaseAdminClient();
  if (!client) {
    throw new DatabaseError(
      'Database service is not configured for authentication',
      undefined,
      'AuthRepository',
    );
  }
  return client;
}

/**
 * Supabase PostgreSQL implementation using ONLY the backend `service_role` client.
 * Never calls `supabase.auth.*` and never exposes JWT sessions.
 */
export class SupabaseAuthRepository implements AuthRepository {
  async findRoleIdByName(role: AuthRole): Promise<string | null> {
    return withAuthDbSpan('select', 'roles', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('roles')
        .select('id')
        .eq('name', role)
        .maybeSingle();

      if (error) {
        throw new DatabaseError('Failed to resolve role record', error, 'AuthRepository');
      }
      return data?.id ? String(data.id) : null;
    });
  }

  async getPermissionsByRole(role: AuthRole): Promise<AuthPermission[]> {
    return withAuthDbSpan('select', 'role_permissions', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('roles')
        .select('role_permissions(permissions(code))')
        .eq('name', role)
        .maybeSingle();

      if (error || !data) {
        // Fallback to static least-privilege matrix if DB lookup is unavailable
        return [...getPermissionsForRole(role)];
      }

      const codes = new Set<AuthPermission>();
      const rpList = (data as { role_permissions?: Array<{ permissions?: { code?: string } | null }> })
        .role_permissions;
      if (Array.isArray(rpList)) {
        for (const item of rpList) {
          const code = item?.permissions?.code;
          if (typeof code === 'string') {
            codes.add(code as AuthPermission);
          }
        }
      }

      if (codes.size === 0) {
        return [...getPermissionsForRole(role)];
      }
      return Array.from(codes);
    });
  }

  async getSellerStoreIds(userId: string): Promise<string[]> {
    return withAuthDbSpan('select', 'seller_stores', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('sellers')
        .select('id, seller_stores(store_id)')
        .eq('profile_id', userId)
        .eq('status', 'active')
        .maybeSingle();

      if (error || !data) {
        return [];
      }

      const storeIds: string[] = [];
      const stores = (data as { seller_stores?: Array<{ store_id?: string }> }).seller_stores;
      if (Array.isArray(stores)) {
        for (const s of stores) {
          if (s.store_id) storeIds.push(String(s.store_id));
        }
      }
      return storeIds;
    });
  }

  async createUser(params: CreateUserParams): Promise<UserEntity> {
    const roleId = await this.findRoleIdByName(params.role);
    if (!roleId) {
      throw new DatabaseError(`Role "${params.role}" is not seeded in database`, undefined, 'AuthRepository');
    }

    return withAuthDbSpan('insert', 'users', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('users')
        .insert({
          full_name: params.fullName,
          email: params.email,
          phone_number: params.phoneNumber,
          password_hash: params.passwordHash,
          role_id: roleId,
          role: params.role,
          account_status: params.accountStatus ?? 'ACTIVE',
          email_verified: params.emailVerified ?? false,
          phone_verified: params.phoneVerified ?? false,
        })
        .select('*')
        .single();

      if (error) {
        handlePgUniqueViolation(error);
      }

      return mapUserRow(data as Record<string, unknown>);
    });
  }

  async findUserByEmail(email: string): Promise<UserEntity | null> {
    return withAuthDbSpan('select', 'users', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('users')
        .select('*')
        .eq('email', email)
        .maybeSingle();

      if (error) {
        throw new DatabaseError('Failed to fetch user by email', error, 'AuthRepository');
      }
      return data ? mapUserRow(data as Record<string, unknown>) : null;
    });
  }

  async findUserByPhone(phoneNumber: string): Promise<UserEntity | null> {
    return withAuthDbSpan('select', 'users', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('users')
        .select('*')
        .eq('phone_number', phoneNumber)
        .maybeSingle();

      if (error) {
        throw new DatabaseError('Failed to fetch user by phone', error, 'AuthRepository');
      }
      return data ? mapUserRow(data as Record<string, unknown>) : null;
    });
  }

  async findUserById(userId: string): Promise<UserEntity | null> {
    return withAuthDbSpan('select', 'users', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('users')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        throw new DatabaseError('Failed to fetch user by ID', error, 'AuthRepository');
      }
      return data ? mapUserRow(data as Record<string, unknown>) : null;
    });
  }

  async countUsersByRole(role: AuthRole): Promise<number> {
    return withAuthDbSpan('count', 'users', async () => {
      const client = requireClient();
      const { count, error } = await client
        .from('users')
        .select('id', { count: 'exact', head: true })
        .eq('role', role);

      if (error) {
        throw new DatabaseError('Failed to count users by role', error, 'AuthRepository');
      }
      return count ?? 0;
    });
  }

  async updateUserProfile(
    userId: string,
    updates: { fullName?: string; phoneNumber?: string },
  ): Promise<UserEntity> {
    return withAuthDbSpan('update', 'users', async () => {
      const client = requireClient();
      const patch: Record<string, unknown> = {};
      if (updates.fullName !== undefined) patch.full_name = updates.fullName;
      if (updates.phoneNumber !== undefined) patch.phone_number = updates.phoneNumber;

      const { data, error } = await client
        .from('users')
        .update(patch)
        .eq('id', userId)
        .select('*')
        .single();

      if (error) {
        handlePgUniqueViolation(error);
      }
      return mapUserRow(data as Record<string, unknown>);
    });
  }

  async updateUserPassword(userId: string, passwordHash: string): Promise<void> {
    return withAuthDbSpan('update', 'users', async () => {
      const client = requireClient();
      const { error } = await client
        .from('users')
        .update({
          password_hash: passwordHash,
          password_changed_at: new Date().toISOString(),
          failed_login_attempts: 0,
          locked_until: null,
        })
        .eq('id', userId);

      if (error) {
        throw new DatabaseError('Failed to update user password', error, 'AuthRepository');
      }
    });
  }

  async updateUserRole(userId: string, role: AuthRole): Promise<UserEntity> {
    const roleId = await this.findRoleIdByName(role);
    if (!roleId) {
      throw new DatabaseError(`Role "${role}" is not seeded in database`, undefined, 'AuthRepository');
    }

    return withAuthDbSpan('update', 'users', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('users')
        .update({ role_id: roleId, role })
        .eq('id', userId)
        .select('*')
        .single();

      if (error) {
        throw new DatabaseError('Failed to update user role', error, 'AuthRepository');
      }
      return mapUserRow(data as Record<string, unknown>);
    });
  }

  async updateUserAccountStatus(
    userId: string,
    accountStatus: AccountStatus,
  ): Promise<UserEntity> {
    return withAuthDbSpan('update', 'users', async () => {
      const client = requireClient();
      const patch: Record<string, unknown> = { account_status: accountStatus };
      if (accountStatus === 'ACTIVE') {
        patch.failed_login_attempts = 0;
        patch.locked_until = null;
      }

      const { data, error } = await client
        .from('users')
        .update(patch)
        .eq('id', userId)
        .select('*')
        .single();

      if (error) {
        throw new DatabaseError('Failed to update account status', error, 'AuthRepository');
      }
      return mapUserRow(data as Record<string, unknown>);
    });
  }

  async recordFailedLogin(
    userId: string,
    failedAttempts: number,
    lockedUntil: string | null,
    accountStatus?: AccountStatus,
  ): Promise<void> {
    return withAuthDbSpan('update', 'users', async () => {
      const client = requireClient();
      const patch: Record<string, unknown> = {
        failed_login_attempts: failedAttempts,
        locked_until: lockedUntil,
      };
      if (accountStatus) {
        patch.account_status = accountStatus;
      }
      const { error } = await client.from('users').update(patch).eq('id', userId);
      if (error) {
        throw new DatabaseError('Failed to record failed login attempt', error, 'AuthRepository');
      }
    });
  }

  async recordSuccessfulLogin(userId: string): Promise<void> {
    return withAuthDbSpan('update', 'users', async () => {
      const client = requireClient();
      const { error } = await client
        .from('users')
        .update({
          failed_login_attempts: 0,
          locked_until: null,
          last_login_at: new Date().toISOString(),
        })
        .eq('id', userId);

      if (error) {
        throw new DatabaseError('Failed to update login metadata', error, 'AuthRepository');
      }
    });
  }

  async listUsers(filters: ListUsersFilters): Promise<PaginatedUsersResult> {
    return withAuthDbSpan('select', 'users', async () => {
      const client = requireClient();
      const from = (filters.page - 1) * filters.pageSize;
      const to = from + filters.pageSize - 1;

      let query = client
        .from('users')
        .select(
          'id, full_name, email, phone_number, role_id, role, account_status, email_verified, email_verified_at, phone_verified, phone_verified_at, failed_login_attempts, locked_until, last_login_at, password_changed_at, created_at, updated_at',
          { count: 'exact' },
        )
        .order('created_at', { ascending: false })
        .range(from, to);

      if (filters.role) query = query.eq('role', filters.role);
      if (filters.accountStatus) query = query.eq('account_status', filters.accountStatus);

      const { data, error, count } = await query;
      if (error) {
        throw new DatabaseError('Failed to list users', error, 'AuthRepository');
      }

      return {
        items: (data ?? []).map((row) => toSafeUserDTO(mapUserRow(row as Record<string, unknown>))),
        page: filters.page,
        pageSize: filters.pageSize,
        total: count ?? 0,
      };
    });
  }

  async createSessionWithTokens(
    params: CreateSessionWithTokensParams,
  ): Promise<CreatedSessionResult> {
    return withAuthDbSpan('insert', 'user_sessions', async () => {
      const client = requireClient();

      const { data: sessionRow, error: sessionErr } = await client
        .from('user_sessions')
        .insert({
          user_id: params.userId,
          session_status: 'ACTIVE',
          ip_address: params.ipAddress,
          user_agent: params.userAgent,
          device_label: params.deviceLabel,
          expires_at: params.sessionExpiresAt,
        })
        .select('*')
        .single();

      if (sessionErr || !sessionRow) {
        throw new DatabaseError('Failed to create user session', sessionErr, 'AuthRepository');
      }

      const session = mapSessionRow(sessionRow as Record<string, unknown>);

      const { data: accessRow, error: accessErr } = await client
        .from('access_tokens')
        .insert({
          user_id: params.userId,
          session_id: session.id,
          token_hash: params.accessTokenHash,
          expires_at: params.accessTokenExpiresAt,
        })
        .select('id')
        .single();

      if (accessErr || !accessRow) {
        await client.from('user_sessions').delete().eq('id', session.id);
        throw new DatabaseError('Failed to persist access token', accessErr, 'AuthRepository');
      }

      const { data: refreshRow, error: refreshErr } = await client
        .from('refresh_tokens')
        .insert({
          user_id: params.userId,
          session_id: session.id,
          token_hash: params.refreshTokenHash,
          token_family_id: params.tokenFamilyId,
          expires_at: params.refreshTokenExpiresAt,
        })
        .select('id')
        .single();

      if (refreshErr || !refreshRow) {
        await client.from('user_sessions').delete().eq('id', session.id);
        throw new DatabaseError('Failed to persist refresh token', refreshErr, 'AuthRepository');
      }

      return {
        session,
        accessTokenId: String(accessRow.id),
        refreshTokenId: String(refreshRow.id),
      };
    });
  }

  async validateAccessToken(tokenHash: string): Promise<ValidatedAccessTokenContext | null> {
    return withAuthDbSpan('select', 'access_tokens', async () => {
      const client = requireClient();

      const { data: tokenRow, error: tokenErr } = await client
        .from('access_tokens')
        .select('id, user_id, session_id, expires_at, revoked_at')
        .eq('token_hash', tokenHash)
        .maybeSingle();

      if (tokenErr) {
        throw new DatabaseError('Failed to validate access token', tokenErr, 'AuthRepository');
      }
      if (!tokenRow) {
        return null;
      }

      const { data: sessionRow, error: sessionErr } = await client
        .from('user_sessions')
        .select('*')
        .eq('id', String(tokenRow.session_id))
        .maybeSingle();

      if (sessionErr) {
        throw new DatabaseError('Failed to verify session state', sessionErr, 'AuthRepository');
      }
      if (!sessionRow) {
        return null;
      }

      const { data: userRow, error: userErr } = await client
        .from('users')
        .select('*')
        .eq('id', String(tokenRow.user_id))
        .maybeSingle();

      if (userErr) {
        throw new DatabaseError('Failed to load authenticated user', userErr, 'AuthRepository');
      }
      if (!userRow) {
        return null;
      }

      const user = mapUserRow(userRow as Record<string, unknown>);
      const session = mapSessionRow(sessionRow as Record<string, unknown>);
      const permissions = await this.getPermissionsByRole(user.role);
      const storeIds = user.role === 'SELLER' ? await this.getSellerStoreIds(user.id) : [];

      return {
        accessTokenId: String(tokenRow.id),
        accessTokenExpiresAt: String(tokenRow.expires_at),
        accessTokenRevokedAt: tokenRow.revoked_at ? String(tokenRow.revoked_at) : null,
        session,
        user,
        permissions,
        storeIds,
      };
    });
  }

  async touchSessionActivity(sessionId: string): Promise<void> {
    return withAuthDbSpan('update', 'user_sessions', async () => {
      const client = requireClient();
      await client
        .from('user_sessions')
        .update({ last_activity_at: new Date().toISOString() })
        .eq('id', sessionId)
        .eq('session_status', 'ACTIVE');
    });
  }

  async listUserSessions(userId: string): Promise<UserSessionEntity[]> {
    return withAuthDbSpan('select', 'user_sessions', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('user_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('last_activity_at', { ascending: false });

      if (error) {
        throw new DatabaseError('Failed to list user sessions', error, 'AuthRepository');
      }
      return (data ?? []).map((row) => mapSessionRow(row as Record<string, unknown>));
    });
  }

  async findSessionById(sessionId: string): Promise<UserSessionEntity | null> {
    return withAuthDbSpan('select', 'user_sessions', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('user_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();

      if (error) {
        throw new DatabaseError('Failed to fetch session', error, 'AuthRepository');
      }
      return data ? mapSessionRow(data as Record<string, unknown>) : null;
    });
  }

  async revokeSession(sessionId: string, reason: string): Promise<RevokeSessionResult> {
    return withAuthDbSpan('rpc', 'auth_revoke_session', async () => {
      const client = requireClient();
      const { data, error } = await client.rpc('auth_revoke_session', {
        p_session_id: sessionId,
        p_reason: reason,
      });

      if (error || !data) {
        throw new DatabaseError('Failed to revoke session', error, 'AuthRepository');
      }

      const payload = data as Record<string, unknown>;
      return {
        sessionId: String(payload.session_id ?? sessionId),
        accessTokensRevoked: Number(payload.access_tokens_revoked ?? 0),
        refreshTokensRevoked: Number(payload.refresh_tokens_revoked ?? 0),
      };
    });
  }

  async revokeAllUserSessions(userId: string, reason: string): Promise<RevokeAllSessionsResult> {
    return withAuthDbSpan('rpc', 'auth_revoke_all_user_sessions', async () => {
      const client = requireClient();
      const { data, error } = await client.rpc('auth_revoke_all_user_sessions', {
        p_user_id: userId,
        p_reason: reason,
      });

      if (error || !data) {
        throw new DatabaseError('Failed to revoke user sessions', error, 'AuthRepository');
      }

      const payload = data as Record<string, unknown>;
      return {
        userId: String(payload.user_id ?? userId),
        sessionsRevoked: Number(payload.sessions_revoked ?? 0),
        accessTokensRevoked: Number(payload.access_tokens_revoked ?? 0),
        refreshTokensRevoked: Number(payload.refresh_tokens_revoked ?? 0),
      };
    });
  }

  async rotateRefreshToken(params: RotateRefreshTokenParams): Promise<RotateRefreshResult> {
    return withAuthDbSpan('rpc', 'auth_rotate_refresh_token', async () => {
      const client = requireClient();
      const { data, error } = await client.rpc('auth_rotate_refresh_token', {
        p_current_token_hash: params.currentTokenHash,
        p_new_access_token_hash: params.newAccessTokenHash,
        p_new_access_expires_at: params.newAccessTokenExpiresAt,
        p_new_refresh_token_hash: params.newRefreshTokenHash,
        p_new_refresh_expires_at: params.newRefreshTokenExpiresAt,
      });

      if (error || !data) {
        throw new DatabaseError('Refresh token rotation failed', error, 'AuthRepository');
      }

      const payload = data as Record<string, unknown>;
      const status = String(payload.status);

      if (status === 'ROTATED') {
        return {
          status: 'ROTATED',
          user: mapUserRow(payload.user as Record<string, unknown>),
          sessionId: String(payload.session_id),
          tokenFamilyId: String(payload.token_family_id),
          accessTokenId: String(payload.access_token_id),
          refreshTokenId: String(payload.refresh_token_id),
        };
      }

      if (status === 'REUSE_DETECTED') {
        return {
          status: 'REUSE_DETECTED',
          userId: String(payload.user_id),
          sessionId: String(payload.session_id),
          tokenFamilyId: String(payload.token_family_id),
        };
      }

      return {
        status: status as
          | 'NOT_FOUND'
          | 'EXPIRED'
          | 'SESSION_INACTIVE'
          | 'SESSION_EXPIRED'
          | 'ACCOUNT_INACTIVE',
        ...(payload.user_id ? { userId: String(payload.user_id) } : {}),
        ...(payload.session_id ? { sessionId: String(payload.session_id) } : {}),
      };
    });
  }

  async createPasswordResetToken(params: {
    userId: string;
    tokenHash: string;
    expiresAt: string;
  }): Promise<void> {
    return withAuthDbSpan('insert', 'password_reset_tokens', async () => {
      const client = requireClient();
      const { error } = await client.from('password_reset_tokens').insert({
        user_id: params.userId,
        token_hash: params.tokenHash,
        expires_at: params.expiresAt,
      });

      if (error) {
        throw new DatabaseError('Failed to create password reset token', error, 'AuthRepository');
      }
    });
  }

  async consumePasswordResetToken(
    tokenHash: string,
    newPasswordHash: string,
  ): Promise<ConsumePasswordResetResult> {
    return withAuthDbSpan('rpc', 'auth_consume_password_reset', async () => {
      const client = requireClient();
      const { data, error } = await client.rpc('auth_consume_password_reset', {
        p_token_hash: tokenHash,
        p_new_password_hash: newPasswordHash,
      });

      if (error || !data) {
        throw new DatabaseError('Password reset transaction failed', error, 'AuthRepository');
      }

      const payload = data as Record<string, unknown>;
      const status = String(payload.status);
      if (status === 'RESET') {
        return { status: 'RESET', userId: String(payload.user_id) };
      }
      return {
        status: status as 'NOT_FOUND' | 'ALREADY_USED' | 'EXPIRED',
        ...(payload.user_id ? { userId: String(payload.user_id) } : {}),
      };
    });
  }

  async createAdminInvitation(params: {
    email: string;
    role: PrivilegedRole;
    tokenHash: string;
    invitedBy: string | null;
    expiresAt: string;
  }): Promise<AdminInvitationEntity> {
    return withAuthDbSpan('insert', 'admin_invitations', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('admin_invitations')
        .insert({
          email: params.email,
          role: params.role,
          token_hash: params.tokenHash,
          invited_by: params.invitedBy,
          expires_at: params.expiresAt,
        })
        .select('*')
        .single();

      if (error) {
        throw new DatabaseError('Failed to create admin invitation', error, 'AuthRepository');
      }
      return mapInvitationRow(data as Record<string, unknown>);
    });
  }

  async findAdminInvitationByHash(tokenHash: string): Promise<AdminInvitationEntity | null> {
    return withAuthDbSpan('select', 'admin_invitations', async () => {
      const client = requireClient();
      const { data, error } = await client
        .from('admin_invitations')
        .select('*')
        .eq('token_hash', tokenHash)
        .maybeSingle();

      if (error) {
        throw new DatabaseError('Failed to look up admin invitation', error, 'AuthRepository');
      }
      return data ? mapInvitationRow(data as Record<string, unknown>) : null;
    });
  }

  async markAdminInvitationAccepted(invitationId: string): Promise<void> {
    return withAuthDbSpan('update', 'admin_invitations', async () => {
      const client = requireClient();
      const { error } = await client
        .from('admin_invitations')
        .update({ accepted_at: new Date().toISOString() })
        .eq('id', invitationId);

      if (error) {
        throw new DatabaseError('Failed to mark admin invitation accepted', error, 'AuthRepository');
      }
    });
  }
}

const defaultAuthRepository = new SupabaseAuthRepository();
let activeAuthRepository: AuthRepository = defaultAuthRepository;

export function getAuthRepository(): AuthRepository {
  return activeAuthRepository;
}

export function setAuthRepository(repository: AuthRepository | null): void {
  activeAuthRepository = repository ?? defaultAuthRepository;
}
