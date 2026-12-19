import { getSupabaseAnonClient } from '../../config/supabase.js';
import {
  AuthenticationError,
  ExternalServiceError,
  loggingService,
} from '../../logging/index.js';

export interface LoginInput {
  email: string;
  password: string;
}

export interface RefreshTokenInput {
  refreshToken: string;
}

export interface AuthSessionResult {
  accessToken: string;
  refreshToken: string;
  userId: string;
  role: string;
}

export interface AuthProviderAdapter {
  signIn(input: LoginInput): Promise<AuthSessionResult | null>;
  refresh(refreshToken: string): Promise<AuthSessionResult | null>;
  signOut(userId: string): Promise<void>;
}

const supabaseAuthAdapter: AuthProviderAdapter = {
  async signIn(input) {
    const client = getSupabaseAnonClient();
    if (!client) {
      throw new ExternalServiceError('Supabase auth client is not configured', undefined, 'AuthService');
    }

    const { data, error } = await client.auth.signInWithPassword({
      email: input.email,
      password: input.password,
    });

    if (error || !data.session || !data.user) {
      return null;
    }

    return {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      userId: data.user.id,
      role: typeof data.user.app_metadata?.role === 'string' ? data.user.app_metadata.role : 'customer',
    };
  },

  async refresh(refreshToken) {
    const client = getSupabaseAnonClient();
    if (!client) {
      throw new ExternalServiceError('Supabase auth client is not configured', undefined, 'AuthService');
    }

    const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session || !data.user) {
      return null;
    }

    return {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      userId: data.user.id,
      role: typeof data.user.app_metadata?.role === 'string' ? data.user.app_metadata.role : 'customer',
    };
  },

  async signOut() {
    // Stateless JWT sign-out hook; Supabase session revocation can be invoked when wired
  },
};

export class AuthService {
  constructor(private adapter: AuthProviderAdapter = supabaseAuthAdapter) {}

  public setAdapter(adapter: AuthProviderAdapter): void {
    this.adapter = adapter;
  }

  public async login(input: LoginInput): Promise<AuthSessionResult> {
    const session = await this.adapter.signIn(input);
    if (!session) {
      await loggingService.recordSecurityEvent({
        eventType: 'LOGIN_FAILED',
        severity: 'MEDIUM',
        description: 'Authentication failed due to invalid credentials',
        immediate: true,
      });
      await loggingService.recordAudit({
        action: 'LOGIN_FAILED',
        entityType: 'auth_session',
        status: 'failure',
        critical: true,
      });
      throw new AuthenticationError('Invalid login credentials', undefined, 'AuthService');
    }

    await loggingService.recordAudit({
      action: 'LOGIN_SUCCESS',
      entityType: 'auth_session',
      entityId: session.userId,
      actorId: session.userId,
      actorRole: session.role,
      status: 'success',
      critical: true,
    });

    loggingService.info({
      moduleContext: 'AuthService',
      message: 'User authenticated successfully',
      metadata: { userId: session.userId, role: session.role },
    });

    return session;
  }

  public async refreshToken(input: RefreshTokenInput): Promise<AuthSessionResult> {
    const session = await this.adapter.refresh(input.refreshToken);
    if (!session) {
      await loggingService.recordSecurityEvent({
        eventType: 'INVALID_REFRESH_TOKEN',
        severity: 'HIGH',
        description: 'Invalid, expired, or reused refresh token presented',
        immediate: true,
      });
      await loggingService.recordAudit({
        action: 'INVALID_REFRESH_TOKEN',
        entityType: 'auth_session',
        status: 'failure',
        critical: true,
      });
      throw new AuthenticationError('Invalid or expired refresh token', undefined, 'AuthService');
    }

    await loggingService.recordAudit({
      action: 'TOKEN_REFRESH',
      entityType: 'auth_session',
      entityId: session.userId,
      actorId: session.userId,
      actorRole: session.role,
      status: 'success',
    });

    return session;
  }

  public async logout(userId: string, role: string): Promise<void> {
    await this.adapter.signOut(userId);
    await loggingService.recordAudit({
      action: 'LOGOUT',
      entityType: 'auth_session',
      entityId: userId,
      actorId: userId,
      actorRole: role,
      status: 'success',
      critical: true,
    });
  }
}

export const authService = new AuthService();
