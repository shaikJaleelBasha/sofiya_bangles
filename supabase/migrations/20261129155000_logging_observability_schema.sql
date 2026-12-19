-- ============================================================================
-- Sofiya Bangles - Centralized Logging, Audit & Security Observability Schema
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Application Logs Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.application_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    level TEXT NOT NULL CHECK (level IN ('FATAL', 'ERROR', 'WARN', 'INFO', 'DEBUG', 'TRACE')),
    message TEXT NOT NULL,
    request_id TEXT,
    trace_id TEXT,
    span_id TEXT,
    environment TEXT NOT NULL CHECK (environment IN ('development', 'test', 'staging', 'production')),
    service_name TEXT NOT NULL,
    app_version TEXT NOT NULL,
    http_method TEXT,
    endpoint TEXT,
    status_code INTEGER CHECK (status_code IS NULL OR (status_code >= 100 AND status_code <= 599)),
    status_message TEXT,
    duration_ms NUMERIC(12, 3) CHECK (duration_ms IS NULL OR duration_ms >= 0),
    response_size_bytes BIGINT CHECK (response_size_bytes IS NULL OR response_size_bytes >= 0),
    outcome TEXT CHECK (outcome IS NULL OR outcome IN ('success', 'client_error', 'server_error', 'aborted', 'internal')),
    ip_address INET,
    ip_version TEXT CHECK (ip_version IS NULL OR ip_version IN ('IPv4', 'IPv6', 'unknown')),
    user_agent TEXT,
    browser TEXT,
    os TEXT,
    device_type TEXT,
    user_id UUID,
    user_role TEXT,
    module_context TEXT,
    error_name TEXT,
    error_message TEXT,
    error_stack TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_app_logs_created_at ON public.application_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_logs_level_created_at ON public.application_logs (level, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_logs_request_id ON public.application_logs (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_app_logs_trace_id ON public.application_logs (trace_id) WHERE trace_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_app_logs_ip_address ON public.application_logs (ip_address) WHERE ip_address IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_app_logs_user_id ON public.application_logs (user_id, created_at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_app_logs_endpoint ON public.application_logs (endpoint, created_at DESC) WHERE endpoint IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_app_logs_status_code ON public.application_logs (status_code, created_at DESC) WHERE status_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_app_logs_env_created_at ON public.application_logs (environment, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_logs_errors ON public.application_logs (created_at DESC) WHERE level IN ('FATAL', 'ERROR');
CREATE INDEX IF NOT EXISTS idx_app_logs_metadata_gin ON public.application_logs USING GIN (metadata);

-- ----------------------------------------------------------------------------
-- 2. Immutable Business Audit Logs Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    actor_id UUID,
    actor_role TEXT,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    request_id TEXT,
    trace_id TEXT,
    ip_address INET,
    environment TEXT NOT NULL CHECK (environment IN ('development', 'test', 'staging', 'production')),
    service_name TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('success', 'failure')),
    change_set JSONB NOT NULL DEFAULT '{}'::jsonb,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id ON public.audit_logs (actor_id, created_at DESC) WHERE actor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON public.audit_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_request_id ON public.audit_logs (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_trace_id ON public.audit_logs (trace_id) WHERE trace_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_logs_env_created_at ON public.audit_logs (environment, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_metadata_gin ON public.audit_logs USING GIN (metadata);

-- ----------------------------------------------------------------------------
-- 3. Security Events Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.security_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    description TEXT NOT NULL,
    actor_id UUID,
    actor_role TEXT,
    ip_address INET,
    ip_version TEXT CHECK (ip_version IS NULL OR ip_version IN ('IPv4', 'IPv6', 'unknown')),
    endpoint TEXT,
    http_method TEXT,
    user_agent TEXT,
    request_id TEXT,
    trace_id TEXT,
    environment TEXT NOT NULL CHECK (environment IN ('development', 'test', 'staging', 'production')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_security_events_created_at ON public.security_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_type ON public.security_events (event_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_severity ON public.security_events (severity, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_security_events_actor_id ON public.security_events (actor_id, created_at DESC) WHERE actor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_security_events_ip_address ON public.security_events (ip_address, created_at DESC) WHERE ip_address IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_security_events_request_id ON public.security_events (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_security_events_trace_id ON public.security_events (trace_id) WHERE trace_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_security_events_metadata_gin ON public.security_events USING GIN (metadata);

-- ----------------------------------------------------------------------------
-- 4. Row Level Security & Restricted Permissions
-- ----------------------------------------------------------------------------
ALTER TABLE public.application_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;

-- Deny all direct client access (anon & authenticated); only backend service_role accesses logs
REVOKE ALL ON public.application_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.audit_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.security_events FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT ON public.application_logs TO service_role;
GRANT SELECT, INSERT ON public.audit_logs TO service_role;
GRANT SELECT, INSERT ON public.security_events TO service_role;

-- ----------------------------------------------------------------------------
-- 5. Append-Only Immutability Protection on Audit & Security Logs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_log_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF current_setting('app.allow_log_retention', true) = 'on' AND TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION 'IMMUTABLE_LOG_TABLE: % operations are forbidden on %', TG_OP, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
    BEFORE UPDATE OR DELETE ON public.audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_log_tampering();

DROP TRIGGER IF EXISTS trg_security_events_immutable ON public.security_events;
CREATE TRIGGER trg_security_events_immutable
    BEFORE UPDATE OR DELETE ON public.security_events
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_log_tampering();

-- ----------------------------------------------------------------------------
-- 6. Retention Policy Cleanup Function
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.purge_expired_observability_logs(
    p_app_log_days INTEGER DEFAULT 30,
    p_security_event_days INTEGER DEFAULT 180,
    p_audit_log_days INTEGER DEFAULT 365
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_app_deleted BIGINT := 0;
    v_sec_deleted BIGINT := 0;
    v_audit_deleted BIGINT := 0;
BEGIN
    IF p_app_log_days < 1 OR p_security_event_days < 7 OR p_audit_log_days < 30 THEN
        RAISE EXCEPTION 'INVALID_RETENTION_WINDOW: Retention thresholds below safety minimum';
    END IF;

    PERFORM set_config('app.allow_log_retention', 'on', true);

    DELETE FROM public.application_logs
    WHERE created_at < now() - make_interval(days => p_app_log_days);
    GET DIAGNOSTICS v_app_deleted = ROW_COUNT;

    DELETE FROM public.security_events
    WHERE created_at < now() - make_interval(days => p_security_event_days);
    GET DIAGNOSTICS v_sec_deleted = ROW_COUNT;

    DELETE FROM public.audit_logs
    WHERE created_at < now() - make_interval(days => p_audit_log_days);
    GET DIAGNOSTICS v_audit_deleted = ROW_COUNT;

    PERFORM set_config('app.allow_log_retention', 'off', true);

    RETURN jsonb_build_object(
        'application_logs_deleted', v_app_deleted,
        'security_events_deleted', v_sec_deleted,
        'audit_logs_deleted', v_audit_deleted,
        'executed_at', now()
    );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_observability_logs(INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.purge_expired_observability_logs(INTEGER, INTEGER, INTEGER) TO service_role;
