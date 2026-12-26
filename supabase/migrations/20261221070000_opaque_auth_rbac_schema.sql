-- ============================================================================
-- Sofiya Bangles - Opaque Token Authentication & RBAC Schema Migration
-- ============================================================================
-- Architecture note:
-- This platform does NOT use Supabase Auth JWT sessions for application auth.
-- Authentication uses CSPRNG opaque access & refresh tokens whose SHA-256
-- hashes are stored in PostgreSQL and validated exclusively by the trusted
-- backend API using its server-side service_role credential.
--
-- Because Supabase RLS evaluates Supabase Auth JWT claims (auth.uid()), it
-- CANNOT automatically interpret custom opaque tokens. Therefore:
--   1. RLS is enabled on ALL auth tables below with zero public policies
--      (deny-by-default for `anon` and `authenticated`).
--   2. All SQL privileges are revoked from PUBLIC, anon, and authenticated.
--   3. Only the backend `service_role` can read/write auth tables and execute
--      transactional SECURITY DEFINER RPC functions.
--   4. All authorization, RBAC, and resource-ownership checks are enforced in
--      the trusted Node.js/Express backend API.
--
-- Note: `public.audit_logs`, `public.application_logs`, and
-- `public.security_events` are already defined with immutability triggers in
-- `20261129155000_logging_observability_schema.sql`. This migration reuses them.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Roles Table (5 Platform Roles)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE CHECK (name IN ('USER', 'BUYER', 'SELLER', 'ADMIN', 'SUPER_ADMIN')),
    description TEXT NOT NULL,
    hierarchy_level INTEGER NOT NULL UNIQUE CHECK (hierarchy_level > 0),
    is_system_role BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT roles_id_name_unique UNIQUE (id, name)
);

-- ----------------------------------------------------------------------------
-- 2. Permissions Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL,
    resource TEXT NOT NULL,
    action TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 3. Role-Permissions Mapping Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.role_permissions (
    role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (role_id, permission_id)
);

CREATE INDEX IF NOT EXISTS idx_role_permissions_permission_id
    ON public.role_permissions (permission_id);

-- ----------------------------------------------------------------------------
-- 4. Users Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL CHECK (char_length(btrim(full_name)) >= 2 AND char_length(full_name) <= 150),
    email TEXT NOT NULL CHECK (email = lower(btrim(email)) AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    phone_number TEXT NOT NULL CHECK (phone_number ~ '^\+[1-9][0-9]{7,14}$'),
    password_hash TEXT NOT NULL CHECK (char_length(password_hash) >= 40),
    role_id UUID NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('USER', 'BUYER', 'SELLER', 'ADMIN', 'SUPER_ADMIN')),
    account_status TEXT NOT NULL DEFAULT 'ACTIVE'
        CHECK (account_status IN ('ACTIVE', 'SUSPENDED', 'LOCKED', 'PENDING_VERIFICATION', 'DEACTIVATED')),
    email_verified BOOLEAN NOT NULL DEFAULT false,
    email_verified_at TIMESTAMPTZ,
    phone_verified BOOLEAN NOT NULL DEFAULT false,
    phone_verified_at TIMESTAMPTZ,
    failed_login_attempts INTEGER NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
    locked_until TIMESTAMPTZ,
    last_login_at TIMESTAMPTZ,
    password_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT users_email_unique UNIQUE (email),
    CONSTRAINT users_phone_unique UNIQUE (phone_number),
    CONSTRAINT users_role_consistency_fk FOREIGN KEY (role_id, role)
        REFERENCES public.roles(id, name) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON public.users (lower(email));
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users (role);
CREATE INDEX IF NOT EXISTS idx_users_account_status ON public.users (account_status);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON public.users (created_at DESC);

-- Auto-update `updated_at` trigger function
CREATE OR REPLACE FUNCTION public.auth_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_roles_updated_at ON public.roles;
CREATE TRIGGER trg_roles_updated_at
    BEFORE UPDATE ON public.roles
    FOR EACH ROW EXECUTE FUNCTION public.auth_set_updated_at();

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON public.users
    FOR EACH ROW EXECUTE FUNCTION public.auth_set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. User Sessions Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    session_status TEXT NOT NULL DEFAULT 'ACTIVE'
        CHECK (session_status IN ('ACTIVE', 'REVOKED', 'EXPIRED', 'COMPROMISED')),
    ip_address INET,
    user_agent TEXT,
    device_label TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_activity_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    revocation_reason TEXT,
    CONSTRAINT user_sessions_expiry_check CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_user_status
    ON public.user_sessions (user_id, session_status, expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_sessions_expires_at
    ON public.user_sessions (expires_at);

-- ----------------------------------------------------------------------------
-- 6. Opaque Access Tokens Table (SHA-256 hashes only - NEVER raw tokens)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.access_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    session_id UUID NOT NULL REFERENCES public.user_sessions(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64,128}$'),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT access_tokens_expiry_check CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_access_tokens_session_id
    ON public.access_tokens (session_id);
CREATE INDEX IF NOT EXISTS idx_access_tokens_user_id
    ON public.access_tokens (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_access_tokens_active_lookup
    ON public.access_tokens (token_hash, expires_at)
    WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_access_tokens_expires_at
    ON public.access_tokens (expires_at);

-- ----------------------------------------------------------------------------
-- 7. Opaque Refresh Tokens Table (SHA-256 hashes + rotation + family reuse)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    session_id UUID NOT NULL REFERENCES public.user_sessions(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64,128}$'),
    token_family_id UUID NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    replaced_by_token_id UUID REFERENCES public.refresh_tokens(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT refresh_tokens_expiry_check CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_session_id
    ON public.refresh_tokens (session_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id
    ON public.refresh_tokens (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_id
    ON public.refresh_tokens (token_family_id);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_expires_at
    ON public.refresh_tokens (expires_at);

-- ----------------------------------------------------------------------------
-- 8. Password Reset Tokens Table (single-use hashed tokens)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64,128}$'),
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT password_reset_tokens_expiry_check CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_id
    ON public.password_reset_tokens (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires_at
    ON public.password_reset_tokens (expires_at);

-- ----------------------------------------------------------------------------
-- 9. Admin Invitations Table (controlled ADMIN / SUPER_ADMIN provisioning)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL CHECK (email = lower(btrim(email)) AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    role TEXT NOT NULL CHECK (role IN ('ADMIN', 'SUPER_ADMIN')),
    token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64,128}$'),
    invited_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT admin_invitations_expiry_check CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_admin_invitations_email
    ON public.admin_invitations (email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_invitations_expires_at
    ON public.admin_invitations (expires_at);

-- ----------------------------------------------------------------------------
-- 10. Seed Roles, Permissions, and Least-Privilege Role-Permission Mappings
-- ----------------------------------------------------------------------------
INSERT INTO public.roles (name, description, hierarchy_level, is_system_role)
VALUES
    ('USER', 'Standard registered user with self-service profile and account access', 10, true),
    ('BUYER', 'Customer account able to browse products, manage cart, and place own orders', 20, true),
    ('SELLER', 'Merchant account able to manage own products, inventory, and seller orders', 30, true),
    ('ADMIN', 'Platform administrator managing users, buyers, sellers, products, and operations', 40, true),
    ('SUPER_ADMIN', 'System owner with full access to administrators, roles, and platform config', 50, true)
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.permissions (code, description, resource, action)
VALUES
    ('profile:read:own', 'View own profile', 'profile', 'read:own'),
    ('profile:update:own', 'Update own profile', 'profile', 'update:own'),
    ('account:manage:own', 'Manage own account and sessions', 'account', 'manage:own'),
    ('products:browse', 'Browse public product catalogue', 'products', 'browse'),
    ('cart:manage:own', 'Manage own shopping cart', 'cart', 'manage:own'),
    ('orders:create:own', 'Create own orders', 'orders', 'create:own'),
    ('orders:read:own', 'View own orders', 'orders', 'read:own'),
    ('products:create:own', 'Create own products', 'products', 'create:own'),
    ('products:manage:own', 'Edit and archive own products', 'products', 'manage:own'),
    ('inventory:manage:own', 'Adjust inventory for own stores', 'inventory', 'manage:own'),
    ('orders:read:seller', 'View orders for own stores', 'orders', 'read:seller'),
    ('sales:manage:own', 'Record and manage sales for own stores', 'sales', 'manage:own'),
    ('users:manage', 'View and manage standard user accounts', 'users', 'manage'),
    ('buyers:manage', 'Manage buyer accounts', 'buyers', 'manage'),
    ('sellers:manage', 'Manage seller accounts', 'sellers', 'manage'),
    ('products:manage:all', 'Manage all platform products', 'products', 'manage:all'),
    ('inventory:manage:all', 'Manage inventory across all stores', 'inventory', 'manage:all'),
    ('orders:read:all', 'View all platform orders', 'orders', 'read:all'),
    ('sales:manage:all', 'Manage all platform sales', 'sales', 'manage:all'),
    ('platform:operate', 'Operate platform workflows', 'platform', 'operate'),
    ('admin:dashboard:view', 'View administrative dashboards', 'admin_dashboard', 'view'),
    ('logs:read', 'Read observability, audit, and security logs', 'logs', 'read'),
    ('admin:invite', 'Invite new ADMIN accounts', 'admin', 'invite'),
    ('admins:manage', 'Manage ADMIN accounts', 'admins', 'manage'),
    ('roles:manage', 'Assign and manage user roles', 'roles', 'manage'),
    ('system:configure', 'Manage system-level configurations', 'system', 'configure'),
    ('super_admin:invite', 'Invite new SUPER_ADMIN accounts', 'super_admin', 'invite'),
    ('users:delete', 'Deactivate or delete platform users', 'users', 'delete')
ON CONFLICT (code) DO NOTHING;

WITH mapping (role_name, perm_code) AS (
    VALUES
        -- USER
        ('USER', 'profile:read:own'),
        ('USER', 'profile:update:own'),
        ('USER', 'account:manage:own'),
        -- BUYER
        ('BUYER', 'profile:read:own'),
        ('BUYER', 'profile:update:own'),
        ('BUYER', 'account:manage:own'),
        ('BUYER', 'products:browse'),
        ('BUYER', 'cart:manage:own'),
        ('BUYER', 'orders:create:own'),
        ('BUYER', 'orders:read:own'),
        -- SELLER
        ('SELLER', 'profile:read:own'),
        ('SELLER', 'profile:update:own'),
        ('SELLER', 'account:manage:own'),
        ('SELLER', 'products:browse'),
        ('SELLER', 'products:create:own'),
        ('SELLER', 'products:manage:own'),
        ('SELLER', 'inventory:manage:own'),
        ('SELLER', 'orders:read:seller'),
        ('SELLER', 'sales:manage:own'),
        -- ADMIN
        ('ADMIN', 'profile:read:own'),
        ('ADMIN', 'profile:update:own'),
        ('ADMIN', 'account:manage:own'),
        ('ADMIN', 'users:manage'),
        ('ADMIN', 'buyers:manage'),
        ('ADMIN', 'sellers:manage'),
        ('ADMIN', 'products:browse'),
        ('ADMIN', 'products:manage:all'),
        ('ADMIN', 'inventory:manage:all'),
        ('ADMIN', 'orders:read:all'),
        ('ADMIN', 'sales:manage:all'),
        ('ADMIN', 'platform:operate'),
        ('ADMIN', 'admin:dashboard:view'),
        ('ADMIN', 'logs:read'),
        ('ADMIN', 'admin:invite'),
        -- SUPER_ADMIN
        ('SUPER_ADMIN', 'profile:read:own'),
        ('SUPER_ADMIN', 'profile:update:own'),
        ('SUPER_ADMIN', 'account:manage:own'),
        ('SUPER_ADMIN', 'users:manage'),
        ('SUPER_ADMIN', 'buyers:manage'),
        ('SUPER_ADMIN', 'sellers:manage'),
        ('SUPER_ADMIN', 'products:browse'),
        ('SUPER_ADMIN', 'products:manage:all'),
        ('SUPER_ADMIN', 'inventory:manage:all'),
        ('SUPER_ADMIN', 'orders:read:all'),
        ('SUPER_ADMIN', 'sales:manage:all'),
        ('SUPER_ADMIN', 'platform:operate'),
        ('SUPER_ADMIN', 'admin:dashboard:view'),
        ('SUPER_ADMIN', 'logs:read'),
        ('SUPER_ADMIN', 'admin:invite'),
        ('SUPER_ADMIN', 'admins:manage'),
        ('SUPER_ADMIN', 'roles:manage'),
        ('SUPER_ADMIN', 'system:configure'),
        ('SUPER_ADMIN', 'super_admin:invite'),
        ('SUPER_ADMIN', 'users:delete')
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM mapping m
JOIN public.roles r ON r.name = m.role_name
JOIN public.permissions p ON p.code = m.perm_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 11. Atomic Transactional RPC Functions (Refresh Rotation, Revocation, Reset)
-- ----------------------------------------------------------------------------

-- Atomically validates & rotates a refresh token, detecting reuse attacks.
CREATE OR REPLACE FUNCTION public.auth_rotate_refresh_token(
    p_current_token_hash TEXT,
    p_new_access_token_hash TEXT,
    p_new_access_expires_at TIMESTAMPTZ,
    p_new_refresh_token_hash TEXT,
    p_new_refresh_expires_at TIMESTAMPTZ
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_token public.refresh_tokens%ROWTYPE;
    v_session public.user_sessions%ROWTYPE;
    v_user public.users%ROWTYPE;
    v_new_refresh_id UUID;
    v_new_access_id UUID;
    v_now TIMESTAMPTZ := now();
BEGIN
    -- Lock the refresh token row to guarantee atomic single-use rotation
    SELECT * INTO v_token
    FROM public.refresh_tokens
    WHERE token_hash = p_current_token_hash
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'NOT_FOUND');
    END IF;

    -- Reuse detection: already rotated or revoked token presented again!
    IF v_token.replaced_by_token_id IS NOT NULL OR v_token.revoked_at IS NOT NULL THEN
        UPDATE public.refresh_tokens
        SET revoked_at = COALESCE(revoked_at, v_now)
        WHERE token_family_id = v_token.token_family_id
          AND revoked_at IS NULL;

        UPDATE public.access_tokens
        SET revoked_at = COALESCE(revoked_at, v_now)
        WHERE session_id = v_token.session_id
          AND revoked_at IS NULL;

        UPDATE public.user_sessions
        SET session_status = 'COMPROMISED',
            revoked_at = COALESCE(revoked_at, v_now),
            revocation_reason = 'refresh_token_reuse_detected'
        WHERE id = v_token.session_id;

        RETURN jsonb_build_object(
            'status', 'REUSE_DETECTED',
            'user_id', v_token.user_id,
            'session_id', v_token.session_id,
            'token_family_id', v_token.token_family_id
        );
    END IF;

    IF v_token.expires_at <= v_now THEN
        UPDATE public.refresh_tokens
        SET revoked_at = v_now
        WHERE id = v_token.id;

        RETURN jsonb_build_object(
            'status', 'EXPIRED',
            'user_id', v_token.user_id,
            'session_id', v_token.session_id
        );
    END IF;

    -- Lock and verify parent session
    SELECT * INTO v_session
    FROM public.user_sessions
    WHERE id = v_token.session_id
    FOR UPDATE;

    IF NOT FOUND OR v_session.session_status <> 'ACTIVE' OR v_session.revoked_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'status', 'SESSION_INACTIVE',
            'user_id', v_token.user_id,
            'session_id', v_token.session_id
        );
    END IF;

    IF v_session.expires_at <= v_now THEN
        UPDATE public.user_sessions
        SET session_status = 'EXPIRED', revoked_at = v_now
        WHERE id = v_session.id;

        RETURN jsonb_build_object(
            'status', 'SESSION_EXPIRED',
            'user_id', v_token.user_id,
            'session_id', v_token.session_id
        );
    END IF;

    -- Verify user account is still active
    SELECT * INTO v_user
    FROM public.users
    WHERE id = v_token.user_id;

    IF NOT FOUND OR v_user.account_status <> 'ACTIVE' THEN
        RETURN jsonb_build_object(
            'status', 'ACCOUNT_INACTIVE',
            'user_id', v_token.user_id,
            'session_id', v_token.session_id
        );
    END IF;

    -- Issue new refresh token in the SAME token family
    INSERT INTO public.refresh_tokens (
        user_id,
        session_id,
        token_hash,
        token_family_id,
        expires_at
    ) VALUES (
        v_user.id,
        v_session.id,
        p_new_refresh_token_hash,
        v_token.token_family_id,
        p_new_refresh_expires_at
    ) RETURNING id INTO v_new_refresh_id;

    -- Mark previous refresh token as rotated/revoked atomically
    UPDATE public.refresh_tokens
    SET revoked_at = v_now,
        replaced_by_token_id = v_new_refresh_id
    WHERE id = v_token.id;

    -- Revoke previous active access tokens bound to this session
    UPDATE public.access_tokens
    SET revoked_at = v_now
    WHERE session_id = v_session.id
      AND revoked_at IS NULL;

    -- Issue new access token
    INSERT INTO public.access_tokens (
        user_id,
        session_id,
        token_hash,
        expires_at
    ) VALUES (
        v_user.id,
        v_session.id,
        p_new_access_token_hash,
        p_new_access_expires_at
    ) RETURNING id INTO v_new_access_id;

    -- Update session activity and extend expiry if appropriate
    UPDATE public.user_sessions
    SET last_activity_at = v_now,
        expires_at = GREATEST(expires_at, p_new_refresh_expires_at)
    WHERE id = v_session.id;

    RETURN jsonb_build_object(
        'status', 'ROTATED',
        'user', jsonb_build_object(
            'id', v_user.id,
            'full_name', v_user.full_name,
            'email', v_user.email,
            'phone_number', v_user.phone_number,
            'role', v_user.role,
            'account_status', v_user.account_status,
            'email_verified', v_user.email_verified,
            'phone_verified', v_user.phone_verified,
            'created_at', v_user.created_at,
            'updated_at', v_user.updated_at
        ),
        'session_id', v_session.id,
        'token_family_id', v_token.token_family_id,
        'access_token_id', v_new_access_id,
        'refresh_token_id', v_new_refresh_id
    );
END;
$$;

-- Atomically revoke a single session and all tokens attached to it.
CREATE OR REPLACE FUNCTION public.auth_revoke_session(
    p_session_id UUID,
    p_reason TEXT DEFAULT 'user_logout'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now TIMESTAMPTZ := now();
    v_access_count INTEGER := 0;
    v_refresh_count INTEGER := 0;
BEGIN
    UPDATE public.user_sessions
    SET session_status = CASE
            WHEN session_status = 'COMPROMISED' THEN 'COMPROMISED'
            ELSE 'REVOKED'
        END,
        revoked_at = COALESCE(revoked_at, v_now),
        revocation_reason = COALESCE(revocation_reason, p_reason)
    WHERE id = p_session_id;

    UPDATE public.access_tokens
    SET revoked_at = v_now
    WHERE session_id = p_session_id
      AND revoked_at IS NULL;
    GET DIAGNOSTICS v_access_count = ROW_COUNT;

    UPDATE public.refresh_tokens
    SET revoked_at = v_now
    WHERE session_id = p_session_id
      AND revoked_at IS NULL;
    GET DIAGNOSTICS v_refresh_count = ROW_COUNT;

    RETURN jsonb_build_object(
        'session_id', p_session_id,
        'access_tokens_revoked', v_access_count,
        'refresh_tokens_revoked', v_refresh_count
    );
END;
$$;

-- Atomically revoke ALL active sessions and tokens for a user.
CREATE OR REPLACE FUNCTION public.auth_revoke_all_user_sessions(
    p_user_id UUID,
    p_reason TEXT DEFAULT 'logout_all'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_now TIMESTAMPTZ := now();
    v_sessions_count INTEGER := 0;
    v_access_count INTEGER := 0;
    v_refresh_count INTEGER := 0;
BEGIN
    UPDATE public.user_sessions
    SET session_status = 'REVOKED',
        revoked_at = COALESCE(revoked_at, v_now),
        revocation_reason = COALESCE(revocation_reason, p_reason)
    WHERE user_id = p_user_id
      AND session_status = 'ACTIVE';
    GET DIAGNOSTICS v_sessions_count = ROW_COUNT;

    UPDATE public.access_tokens
    SET revoked_at = v_now
    WHERE user_id = p_user_id
      AND revoked_at IS NULL;
    GET DIAGNOSTICS v_access_count = ROW_COUNT;

    UPDATE public.refresh_tokens
    SET revoked_at = v_now
    WHERE user_id = p_user_id
      AND revoked_at IS NULL;
    GET DIAGNOSTICS v_refresh_count = ROW_COUNT;

    RETURN jsonb_build_object(
        'user_id', p_user_id,
        'sessions_revoked', v_sessions_count,
        'access_tokens_revoked', v_access_count,
        'refresh_tokens_revoked', v_refresh_count
    );
END;
$$;

-- Atomically consume a password reset token, update password hash, and revoke all sessions.
CREATE OR REPLACE FUNCTION public.auth_consume_password_reset(
    p_token_hash TEXT,
    p_new_password_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reset public.password_reset_tokens%ROWTYPE;
    v_now TIMESTAMPTZ := now();
BEGIN
    SELECT * INTO v_reset
    FROM public.password_reset_tokens
    WHERE token_hash = p_token_hash
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'NOT_FOUND');
    END IF;

    IF v_reset.used_at IS NOT NULL OR v_reset.revoked_at IS NOT NULL THEN
        RETURN jsonb_build_object('status', 'ALREADY_USED', 'user_id', v_reset.user_id);
    END IF;

    IF v_reset.expires_at <= v_now THEN
        UPDATE public.password_reset_tokens
        SET revoked_at = v_now
        WHERE id = v_reset.id;
        RETURN jsonb_build_object('status', 'EXPIRED', 'user_id', v_reset.user_id);
    END IF;

    UPDATE public.password_reset_tokens
    SET used_at = v_now
    WHERE id = v_reset.id;

    UPDATE public.password_reset_tokens
    SET revoked_at = v_now
    WHERE user_id = v_reset.user_id
      AND id <> v_reset.id
      AND used_at IS NULL
      AND revoked_at IS NULL;

    UPDATE public.users
    SET password_hash = p_new_password_hash,
        password_changed_at = v_now,
        failed_login_attempts = 0,
        locked_until = NULL,
        account_status = CASE WHEN account_status = 'LOCKED' THEN 'ACTIVE' ELSE account_status END
    WHERE id = v_reset.user_id;

    PERFORM public.auth_revoke_all_user_sessions(v_reset.user_id, 'password_reset');

    RETURN jsonb_build_object('status', 'RESET', 'user_id', v_reset.user_id);
END;
$$;

-- Retention cleanup for expired/revoked auth tokens and sessions.
CREATE OR REPLACE FUNCTION public.auth_purge_expired_tokens(
    p_retention_days INTEGER DEFAULT 30
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_access_deleted BIGINT := 0;
    v_refresh_deleted BIGINT := 0;
    v_resets_deleted BIGINT := 0;
    v_sessions_deleted BIGINT := 0;
    v_cutoff TIMESTAMPTZ;
BEGIN
    IF p_retention_days < 1 THEN
        RAISE EXCEPTION 'INVALID_RETENTION_WINDOW: Retention days must be >= 1';
    END IF;

    v_cutoff := now() - make_interval(days => p_retention_days);

    DELETE FROM public.access_tokens
    WHERE expires_at < v_cutoff OR (revoked_at IS NOT NULL AND revoked_at < v_cutoff);
    GET DIAGNOSTICS v_access_deleted = ROW_COUNT;

    DELETE FROM public.refresh_tokens
    WHERE expires_at < v_cutoff OR (revoked_at IS NOT NULL AND revoked_at < v_cutoff);
    GET DIAGNOSTICS v_refresh_deleted = ROW_COUNT;

    DELETE FROM public.password_reset_tokens
    WHERE expires_at < v_cutoff OR used_at IS NOT NULL AND used_at < v_cutoff;
    GET DIAGNOSTICS v_resets_deleted = ROW_COUNT;

    DELETE FROM public.user_sessions
    WHERE (expires_at < v_cutoff OR (revoked_at IS NOT NULL AND revoked_at < v_cutoff))
      AND NOT EXISTS (SELECT 1 FROM public.refresh_tokens rt WHERE rt.session_id = user_sessions.id)
      AND NOT EXISTS (SELECT 1 FROM public.access_tokens at WHERE at.session_id = user_sessions.id);
    GET DIAGNOSTICS v_sessions_deleted = ROW_COUNT;

    RETURN jsonb_build_object(
        'access_tokens_deleted', v_access_deleted,
        'refresh_tokens_deleted', v_refresh_deleted,
        'password_reset_tokens_deleted', v_resets_deleted,
        'sessions_deleted', v_sessions_deleted,
        'executed_at', now()
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 12. Row Level Security & Least-Privilege Grants
-- ----------------------------------------------------------------------------
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_invitations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.roles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.permissions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.role_permissions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.users FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.user_sessions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.access_tokens FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.refresh_tokens FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.password_reset_tokens FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.admin_invitations FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.roles, public.permissions, public.role_permissions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.users TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_sessions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.access_tokens TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.refresh_tokens TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.password_reset_tokens TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_invitations TO service_role;

REVOKE ALL ON FUNCTION public.auth_rotate_refresh_token(TEXT, TEXT, TIMESTAMPTZ, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.auth_revoke_session(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.auth_revoke_all_user_sessions(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.auth_consume_password_reset(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.auth_purge_expired_tokens(INTEGER) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.auth_rotate_refresh_token(TEXT, TEXT, TIMESTAMPTZ, TEXT, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.auth_revoke_session(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.auth_revoke_all_user_sessions(UUID, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.auth_consume_password_reset(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.auth_purge_expired_tokens(INTEGER) TO service_role;
