import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_ENV_PATH = path.resolve(__dirname, '../../../../.env');
const LOCAL_ENV_PATH = path.resolve(__dirname, '../../.env');

if (process.env.NODE_ENV !== 'test') {
  if (fs.existsSync(ROOT_ENV_PATH)) {
    dotenv.config({ path: ROOT_ENV_PATH, override: false });
  } else if (fs.existsSync(LOCAL_ENV_PATH)) {
    dotenv.config({ path: LOCAL_ENV_PATH, override: false });
  }
}

/**
 * Resolves Docker secret file paths (either `<VAR>_FILE` or `/run/secrets/*` values)
 * without ever logging secret material.
 */
function resolveSecretValue(envSource: NodeJS.ProcessEnv, key: string): string | undefined {
  const fileVar = envSource[`${key}_FILE`];
  if (fileVar && fs.existsSync(fileVar)) {
    return fs.readFileSync(fileVar, 'utf8').trim();
  }

  const rawValue = envSource[key];
  if (rawValue && rawValue.startsWith('/run/secrets/') && fs.existsSync(rawValue)) {
    return fs.readFileSync(rawValue, 'utf8').trim();
  }

  return rawValue;
}

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    const normalized = val.trim().toLowerCase();
    return normalized === 'true' || normalized === '1' || normalized === 'yes';
  });

const csvListFromEnv = z
  .string()
  .optional()
  .default('')
  .transform((val) =>
    val
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  SERVICE_NAME: z.string().min(1).default('sofiya-bangles-api'),
  APP_VERSION: z.string().min(1).default('1.0.0'),

  // Logging
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
  LOG_PRETTY: booleanFromEnv.optional(),
  LOG_DB_ENABLED: booleanFromEnv.optional(),
  LOG_DB_BATCH_SIZE: z.coerce.number().int().min(1).max(1000).default(50),
  LOG_DB_FLUSH_INTERVAL_MS: z.coerce.number().int().min(100).max(60000).default(2000),
  LOG_DB_MAX_QUEUE_SIZE: z.coerce.number().int().min(10).max(100000).default(2000),
  LOG_DB_MAX_RETRIES: z.coerce.number().int().min(0).max(10).default(3),
  LOG_DB_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(50).max(30000).default(500),
  LOG_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(30),
  LOG_QUERY_MAX_DAYS: z.coerce.number().int().min(1).max(365).default(30),

  // Networking & Proxy Trust
  EXPRESS_TRUST_PROXY: z.string().default('loopback, linklocal, uniquelocal'),
  TRUSTED_PROXIES: csvListFromEnv,
  ALLOWED_CLIENT_CIDRS: csvListFromEnv,
  WEB_URL: z.string().default('http://localhost:3000'),
  MOBILE_APP_SCHEME: z.string().default('sofiya'),
  DEV_HOST_IP: z.string().optional(),

  // Supabase & PostgreSQL
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  DATABASE_URL: z.string().optional(),

  // Opaque Token Authentication & Security
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(2592000).default(604800),
  PASSWORD_RESET_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(86400).default(1800),
  ADMIN_INVITE_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).max(604800).default(86400),
  AUTH_MAX_FAILED_LOGIN_ATTEMPTS: z.coerce.number().int().min(1).max(50).default(5),
  AUTH_LOCKOUT_DURATION_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  AUTH_REQUIRE_EMAIL_VERIFICATION: booleanFromEnv.default(false),
  AUTH_REQUIRE_PHONE_VERIFICATION: booleanFromEnv.default(false),
  AUTH_USE_COOKIES: booleanFromEnv.default(false),
  AUTH_COOKIE_SECURE: booleanFromEnv.optional(),
  AUTH_COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('lax'),
  AUTH_COOKIE_DOMAIN: z.string().optional(),
  SUPER_ADMIN_BOOTSTRAP_SECRET: z.string().min(16).optional(),
  AUTH_EXPOSE_RESET_TOKEN_IN_RESPONSE: booleanFromEnv.default(false),
  AUTH_EXPOSE_MAGIC_LINK_IN_RESPONSE: booleanFromEnv.default(false),
  TOTP_ISSUER: z.string().min(1).default('Sofiya Bangles'),
  TOTP_ENCRYPTION_KEY: z.string().min(32).optional(),
  MFA_CHALLENGE_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(300),
  ADMIN_MAGIC_LINK_TTL_SECONDS: z.coerce.number().int().min(300).max(604800).default(86400),
  ADMIN_ONBOARDING_URL_BASE: z.string().default('http://localhost:3000/admin/onboard'),

  // OpenTelemetry
  OTEL_ENABLED: booleanFromEnv.default(true),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.string().optional(),
  OTEL_METRICS_INTERVAL_MS: z.coerce.number().int().min(1000).max(300000).default(60000),
});

export type AppConfig = z.infer<typeof envSchema> & {
  resolvedLogLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  resolvedLogPretty: boolean;
  resolvedLogDbEnabled: boolean;
  resolvedTrustedProxies: string[];
};

/**
 * Parses and validates environment variables for a given env map.
 * Used both at startup and in isolated environment-configuration tests.
 */
export function loadEnvConfig(envSource: NodeJS.ProcessEnv = process.env): AppConfig {
  const hydrated: Record<string, string | undefined> = {
    ...envSource,
    SUPABASE_URL: resolveSecretValue(envSource, 'SUPABASE_URL'),
    SUPABASE_ANON_KEY: resolveSecretValue(envSource, 'SUPABASE_ANON_KEY'),
    SUPABASE_SECRET_KEY: resolveSecretValue(envSource, 'SUPABASE_SECRET_KEY'),
    DATABASE_URL: resolveSecretValue(envSource, 'DATABASE_URL'),
    SUPER_ADMIN_BOOTSTRAP_SECRET: resolveSecretValue(envSource, 'SUPER_ADMIN_BOOTSTRAP_SECRET'),
    TOTP_ENCRYPTION_KEY: resolveSecretValue(envSource, 'TOTP_ENCRYPTION_KEY'),
  };

  const parsed = envSchema.parse(hydrated);

  const defaultLevel =
    parsed.NODE_ENV === 'development'
      ? 'debug'
      : parsed.NODE_ENV === 'test'
        ? 'warn'
        : 'info';

  const resolvedLogLevel = parsed.LOG_LEVEL ?? defaultLevel;
  const resolvedLogPretty =
    parsed.NODE_ENV === 'production'
      ? false
      : parsed.LOG_PRETTY ?? parsed.NODE_ENV === 'development';

  const resolvedLogDbEnabled =
    parsed.LOG_DB_ENABLED ??
    (parsed.NODE_ENV === 'development' ||
      parsed.NODE_ENV === 'staging' ||
      parsed.NODE_ENV === 'production');

  const defaultTrustedProxies = ['127.0.0.1/32', '::1/128', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'];
  const resolvedTrustedProxies =
    parsed.TRUSTED_PROXIES.length > 0 ? parsed.TRUSTED_PROXIES : defaultTrustedProxies;

  return {
    ...parsed,
    resolvedLogLevel,
    resolvedLogPretty,
    resolvedLogDbEnabled,
    resolvedTrustedProxies,
  };
}

export const env: AppConfig = loadEnvConfig(process.env);
