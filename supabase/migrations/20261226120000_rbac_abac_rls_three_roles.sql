-- ============================================================================
-- Sofiya Bangles - 3-Role RBAC + ABAC + RLS Architecture Migration
-- ============================================================================
-- Builds cleanly on top of:
--   - 20261129155000_logging_observability_schema.sql (audit_logs, etc.)
--   - 20261221070000_opaque_auth_rbac_schema.sql (opaque tokens & sessions)
--
-- Features introduced:
--   1. Consolidates core platform roles to 3 roles: SUPER_ADMIN, ADMIN, USER
--   2. Enforces STRICTLY ONE SUPER_ADMIN via partial unique index
--   3. Adds username, created_by_user_id, onboarding_status, totp_enabled
--   4. Supports passwordless ADMIN Magic-Link onboarding (username + password)
--   5. Adds TOTP MFA (AES-256-GCM encrypted secrets, replay protection, backup codes)
--   6. Adds public.stores, public.store_user_links, public.products
--      with composite FK ensuring product.owner_user_id == store.owner_user_id
--   7. Adds public.product_catalog_view exposing owner details safely to USERs
--   8. Creates restricted role `app_api_rls_user` (NO BYPASSRLS) and genuine
--      PostgreSQL Row Level Security policies driven by transaction-local vars:
--        app.current_user_id, app.current_user_role, app.mfa_verified
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Restricted Non-Superuser Role for Backend-Enforced PostgreSQL RLS
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_api_rls_user') THEN
        CREATE ROLE app_api_rls_user NOLOGIN NOINHERIT NOBYPASSRLS;
    END IF;
END;
$$;

GRANT USAGE ON SCHEMA public TO app_api_rls_user;

-- ----------------------------------------------------------------------------
-- 2. Migrate Existing Users to 3 Core Roles (BUYER -> USER, SELLER -> ADMIN)
--    and Enforce Strictly ONE SUPER_ADMIN at Database Level
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    v_user_role_id UUID;
    v_admin_role_id UUID;
    v_super_role_id UUID;
BEGIN
    SELECT id INTO v_user_role_id FROM public.roles WHERE name = 'USER';
    SELECT id INTO v_admin_role_id FROM public.roles WHERE name = 'ADMIN';
    SELECT id INTO v_super_role_id FROM public.roles WHERE name = 'SUPER_ADMIN';

    IF v_user_role_id IS NOT NULL THEN
        UPDATE public.users SET role_id = v_user_role_id, role = 'USER' WHERE role = 'BUYER';
    END IF;

    IF v_admin_role_id IS NOT NULL THEN
        UPDATE public.users SET role_id = v_admin_role_id, role = 'ADMIN' WHERE role = 'SELLER';
    END IF;
END;
$$;

-- Update roles hierarchy levels to match 3-role design (keep BUYER/SELLER rows non-assignable only if FK referenced)
UPDATE public.roles SET hierarchy_level = 100 WHERE name = 'SUPER_ADMIN';
UPDATE public.roles SET hierarchy_level = 50 WHERE name = 'ADMIN';
UPDATE public.roles SET hierarchy_level = 10 WHERE name = 'USER';

-- Upgrade public.users columns for username, magic-link onboarding & TOTP MFA
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS username TEXT,
    ADD COLUMN IF NOT EXISTS created_by_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS onboarding_status TEXT NOT NULL DEFAULT 'COMPLETED',
    ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT false;

-- Allow password_hash & phone_number to be NULL strictly during PENDING_CREDENTIALS admin onboarding
ALTER TABLE public.users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE public.users ALTER COLUMN phone_number DROP NOT NULL;

-- Drop old rigid constraints safely and add refined constraints
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_phone_unique;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_password_hash_check;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_onboarding_status_check;
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_password_onboarding_check;

ALTER TABLE public.users
    ADD CONSTRAINT users_onboarding_status_check
        CHECK (onboarding_status IN ('PENDING_CREDENTIALS', 'PENDING_TOTP', 'COMPLETED')),
    ADD CONSTRAINT users_password_onboarding_check
        CHECK (
            (onboarding_status = 'PENDING_CREDENTIALS' AND role = 'ADMIN')
            OR (password_hash IS NOT NULL AND char_length(password_hash) >= 40)
        );

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower
    ON public.users (lower(username))
    WHERE username IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_unique_not_null
    ON public.users (phone_number)
    WHERE phone_number IS NOT NULL;

-- DATABASE-LEVEL SINGLE SUPER_ADMIN GUARANTEE
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_single_super_admin
    ON public.users (role)
    WHERE role = 'SUPER_ADMIN';

-- ----------------------------------------------------------------------------
-- 3. Extend public.user_sessions for MFA State & Auth Method
-- ----------------------------------------------------------------------------
ALTER TABLE public.user_sessions
    ADD COLUMN IF NOT EXISTS mfa_verified BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS mfa_verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS auth_method TEXT NOT NULL DEFAULT 'password'
        CHECK (auth_method IN ('password', 'password+totp', 'magic_link', 'bootstrap'));

-- ----------------------------------------------------------------------------
-- 4. TOTP MFA Factors Table (AES-256-GCM Encrypted Secrets + Anti-Replay)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_totp_factors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
    secret_encrypted TEXT NOT NULL,
    secret_iv TEXT NOT NULL,
    secret_auth_tag TEXT NOT NULL,
    is_verified BOOLEAN NOT NULL DEFAULT false,
    last_used_time_step BIGINT,
    recovery_codes_hash JSONB NOT NULL DEFAULT '[]'::jsonb,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_user_totp_factors_updated_at ON public.user_totp_factors;
CREATE TRIGGER trg_user_totp_factors_updated_at
    BEFORE UPDATE ON public.user_totp_factors
    FOR EACH ROW EXECUTE FUNCTION public.auth_set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. Short-Lived MFA Challenges Table (2-Step Login Challenge Token)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.mfa_challenges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64,128}$'),
    purpose TEXT NOT NULL CHECK (purpose IN ('LOGIN_TOTP', 'TOTP_ENROLL')),
    attempts_remaining INTEGER NOT NULL DEFAULT 5 CHECK (attempts_remaining >= 0),
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT mfa_challenges_expiry_check CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_mfa_challenges_user_id ON public.mfa_challenges (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mfa_challenges_expires_at ON public.mfa_challenges (expires_at);

-- ----------------------------------------------------------------------------
-- 6. Stores Table (Owned by SUPER_ADMIN or ADMIN)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.stores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    name TEXT NOT NULL CHECK (char_length(btrim(name)) >= 2 AND char_length(name) <= 150),
    slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
    description TEXT,
    status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'ARCHIVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT stores_id_owner_unique UNIQUE (id, owner_user_id)
);

CREATE INDEX IF NOT EXISTS idx_stores_owner_user_id ON public.stores (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_stores_status ON public.stores (status);

DROP TRIGGER IF EXISTS trg_stores_updated_at ON public.stores;
CREATE TRIGGER trg_stores_updated_at
    BEFORE UPDATE ON public.stores
    FOR EACH ROW EXECUTE FUNCTION public.auth_set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Passwordless ADMIN Magic-Link Onboarding Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_onboarding_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invited_by_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    target_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL CHECK (email = lower(btrim(email))),
    assigned_store_name TEXT,
    assigned_store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
    token_hash TEXT NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64,128}$'),
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT admin_onboarding_links_expiry_check CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS idx_admin_onboarding_email ON public.admin_onboarding_links (email, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_onboarding_target_user ON public.admin_onboarding_links (target_user_id);

-- ----------------------------------------------------------------------------
-- 8. Store-to-User Links Table (Optional Explicit Association)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.store_user_links (
    store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    linked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (store_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 9. Products Table (Strict Store + Owner Composite FK)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID NOT NULL,
    owner_user_id UUID NOT NULL,
    name TEXT NOT NULL CHECK (char_length(btrim(name)) >= 2 AND char_length(name) <= 180),
    slug TEXT NOT NULL,
    description TEXT,
    price NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    currency TEXT NOT NULL DEFAULT 'INR' CHECK (char_length(currency) = 3),
    stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
    status TEXT NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    CONSTRAINT products_store_owner_fk FOREIGN KEY (store_id, owner_user_id)
        REFERENCES public.stores(id, owner_user_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
    CONSTRAINT products_store_slug_unique UNIQUE (store_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_products_store_id ON public.products (store_id);
CREATE INDEX IF NOT EXISTS idx_products_owner_user_id ON public.products (owner_user_id);
CREATE INDEX IF NOT EXISTS idx_products_status_active ON public.products (status, created_at DESC)
    WHERE deleted_at IS NULL;

DROP TRIGGER IF EXISTS trg_products_updated_at ON public.products;
CREATE TRIGGER trg_products_updated_at
    BEFORE UPDATE ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.auth_set_updated_at();

-- Public-safe catalog view showing product details + owner identity (NO secrets/PII!)
CREATE OR REPLACE VIEW public.product_catalog_view AS
SELECT
    p.id AS product_id,
    p.name,
    p.slug,
    p.description,
    p.price,
    p.currency,
    p.stock_quantity,
    p.status,
    p.created_at,
    p.updated_at,
    p.store_id,
    s.name AS store_name,
    s.slug AS store_slug,
    p.owner_user_id,
    u.full_name AS owner_name,
    u.username AS owner_username,
    u.role AS owner_role
FROM public.products p
JOIN public.stores s ON s.id = p.store_id
JOIN public.users u ON u.id = p.owner_user_id
WHERE p.status = 'PUBLISHED'
  AND p.deleted_at IS NULL
  AND s.status = 'ACTIVE'
  AND u.account_status = 'ACTIVE';

-- ----------------------------------------------------------------------------
-- 10. Seed Additional Permissions for 3-Role RBAC + ABAC
-- ----------------------------------------------------------------------------
INSERT INTO public.permissions (code, description, resource, action)
VALUES
    ('products:read:public', 'View published products from ADMIN and SUPER_ADMIN stores', 'products', 'read:public'),
    ('products:update:own', 'Update own owned products', 'products', 'update:own'),
    ('products:delete:own', 'Delete/archive own owned products', 'products', 'delete:own'),
    ('stores:create:own', 'Create own store', 'stores', 'create:own'),
    ('stores:manage:own', 'Update and manage own owned stores', 'stores', 'manage:own'),
    ('totp:manage:own', 'Enroll, verify, and manage own TOTP MFA factor', 'totp', 'manage:own'),
    ('admins:onboard', 'Onboard new ADMIN accounts via passwordless Magic Link', 'admins', 'onboard'),
    ('audit:read:all', 'Read system-wide audit and security logs', 'audit', 'read:all')
ON CONFLICT (code) DO NOTHING;

WITH mapping (role_name, perm_code) AS (
    VALUES
        -- USER
        ('USER', 'products:read:public'),
        -- ADMIN
        ('ADMIN', 'products:read:public'),
        ('ADMIN', 'products:create:own'),
        ('ADMIN', 'products:update:own'),
        ('ADMIN', 'products:delete:own'),
        ('ADMIN', 'stores:create:own'),
        ('ADMIN', 'stores:manage:own'),
        ('ADMIN', 'totp:manage:own'),
        -- SUPER_ADMIN
        ('SUPER_ADMIN', 'products:read:public'),
        ('SUPER_ADMIN', 'products:create:own'),
        ('SUPER_ADMIN', 'products:update:own'),
        ('SUPER_ADMIN', 'products:delete:own'),
        ('SUPER_ADMIN', 'stores:create:own'),
        ('SUPER_ADMIN', 'stores:manage:own'),
        ('SUPER_ADMIN', 'totp:manage:own'),
        ('SUPER_ADMIN', 'admins:onboard'),
        ('SUPER_ADMIN', 'admins:manage'),
        ('SUPER_ADMIN', 'audit:read:all')
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM mapping m
JOIN public.roles r ON r.name = m.role_name
JOIN public.permissions p ON p.code = m.perm_code
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 11. Atomic RPC: Complete Passwordless ADMIN Magic-Link Onboarding
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auth_complete_admin_onboarding(
    p_token_hash TEXT,
    p_username TEXT,
    p_password_hash TEXT,
    p_phone_number TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_link public.admin_onboarding_links%ROWTYPE;
    v_user public.users%ROWTYPE;
    v_now TIMESTAMPTZ := now();
BEGIN
    SELECT * INTO v_link
    FROM public.admin_onboarding_links
    WHERE token_hash = p_token_hash
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('status', 'NOT_FOUND');
    END IF;

    IF v_link.used_at IS NOT NULL OR v_link.revoked_at IS NOT NULL THEN
        RETURN jsonb_build_object('status', 'ALREADY_USED', 'user_id', v_link.target_user_id);
    END IF;

    IF v_link.expires_at <= v_now THEN
        UPDATE public.admin_onboarding_links SET revoked_at = v_now WHERE id = v_link.id;
        RETURN jsonb_build_object('status', 'EXPIRED', 'user_id', v_link.target_user_id);
    END IF;

    UPDATE public.users
    SET username = lower(btrim(p_username)),
        password_hash = p_password_hash,
        phone_number = COALESCE(p_phone_number, phone_number),
        email_verified = true,
        email_verified_at = COALESCE(email_verified_at, v_now),
        onboarding_status = 'PENDING_TOTP',
        account_status = 'ACTIVE',
        password_changed_at = v_now
    WHERE id = v_link.target_user_id
    RETURNING * INTO v_user;

    UPDATE public.admin_onboarding_links
    SET used_at = v_now
    WHERE id = v_link.id;

    -- Revoke any other pending magic links for the same admin
    UPDATE public.admin_onboarding_links
    SET revoked_at = v_now
    WHERE target_user_id = v_link.target_user_id
      AND id <> v_link.id
      AND used_at IS NULL
      AND revoked_at IS NULL;

    RETURN jsonb_build_object(
        'status', 'COMPLETED',
        'user_id', v_user.id,
        'email', v_user.email,
        'username', v_user.username,
        'role', v_user.role,
        'onboarding_status', v_user.onboarding_status
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 12. Row Level Security Policies (Deny Direct anon/authenticated Access +
--     True Owner-Isolated Policies for `app_api_rls_user`)
-- ----------------------------------------------------------------------------
ALTER TABLE public.user_totp_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mfa_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_onboarding_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_user_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_totp_factors FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.mfa_challenges FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.admin_onboarding_links FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.stores FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.store_user_links FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.products FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.product_catalog_view FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_totp_factors TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mfa_challenges TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_onboarding_links TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stores TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_user_links TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO service_role;
GRANT SELECT ON public.product_catalog_view TO service_role, app_api_rls_user;

-- Restricted grants for app_api_rls_user (subject to RLS policies below)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stores TO app_api_rls_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO app_api_rls_user;
GRANT SELECT, INSERT, DELETE ON public.store_user_links TO app_api_rls_user;

-- STORES RLS Policies
DROP POLICY IF EXISTS stores_select_policy ON public.stores;
CREATE POLICY stores_select_policy ON public.stores
    FOR SELECT TO app_api_rls_user
    USING (
        status = 'ACTIVE'
        OR owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        OR current_setting('app.current_user_role', true) = 'SUPER_ADMIN'
    );

DROP POLICY IF EXISTS stores_insert_owner_only ON public.stores;
CREATE POLICY stores_insert_owner_only ON public.stores
    FOR INSERT TO app_api_rls_user
    WITH CHECK (
        current_setting('app.current_user_role', true) IN ('SUPER_ADMIN', 'ADMIN')
        AND current_setting('app.mfa_verified', true) = 'true'
        AND owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    );

DROP POLICY IF EXISTS stores_update_owner_only ON public.stores;
CREATE POLICY stores_update_owner_only ON public.stores
    FOR UPDATE TO app_api_rls_user
    USING (
        owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        AND current_setting('app.current_user_role', true) IN ('SUPER_ADMIN', 'ADMIN')
        AND current_setting('app.mfa_verified', true) = 'true'
    )
    WITH CHECK (
        owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    );

-- PRODUCTS RLS Policies (Strict Owner Isolation — even SUPER_ADMIN cannot edit/delete ADMIN products)
DROP POLICY IF EXISTS products_select_policy ON public.products;
CREATE POLICY products_select_policy ON public.products
    FOR SELECT TO app_api_rls_user
    USING (
        deleted_at IS NULL
        AND (
            status = 'PUBLISHED'
            OR owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
    );

DROP POLICY IF EXISTS products_insert_owner_only ON public.products;
CREATE POLICY products_insert_owner_only ON public.products
    FOR INSERT TO app_api_rls_user
    WITH CHECK (
        current_setting('app.current_user_role', true) IN ('SUPER_ADMIN', 'ADMIN')
        AND current_setting('app.mfa_verified', true) = 'true'
        AND owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        AND EXISTS (
            SELECT 1 FROM public.stores s
            WHERE s.id = products.store_id
              AND s.owner_user_id = owner_user_id
              AND s.status = 'ACTIVE'
        )
    );

DROP POLICY IF EXISTS products_update_owner_only ON public.products;
CREATE POLICY products_update_owner_only ON public.products
    FOR UPDATE TO app_api_rls_user
    USING (
        owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        AND current_setting('app.current_user_role', true) IN ('SUPER_ADMIN', 'ADMIN')
        AND current_setting('app.mfa_verified', true) = 'true'
    )
    WITH CHECK (
        owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    );

DROP POLICY IF EXISTS products_delete_owner_only ON public.products;
CREATE POLICY products_delete_owner_only ON public.products
    FOR DELETE TO app_api_rls_user
    USING (
        owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        AND current_setting('app.current_user_role', true) IN ('SUPER_ADMIN', 'ADMIN')
        AND current_setting('app.mfa_verified', true) = 'true'
    );

-- STORE_USER_LINKS RLS Policies
DROP POLICY IF EXISTS store_user_links_own_policy ON public.store_user_links;
CREATE POLICY store_user_links_own_policy ON public.store_user_links
    FOR ALL TO app_api_rls_user
    USING (
        user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        OR EXISTS (
            SELECT 1 FROM public.stores s
            WHERE s.id = store_user_links.store_id
              AND s.owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
        )
    )
    WITH CHECK (
        user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    );

REVOKE ALL ON FUNCTION public.auth_complete_admin_onboarding(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auth_complete_admin_onboarding(TEXT, TEXT, TEXT, TEXT) TO service_role;
