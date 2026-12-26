import type { SanitizedErrorInfo } from '../types/logging.types.js';

const REDACTED = '[REDACTED]';

const SENSITIVE_KEY_PATTERNS = [
  'password',
  'passwordhash',
  'password_hash',
  'passwd',
  'pwd',
  'passphrase',
  'secret',
  'bootstrapsecret',
  'bootstrap_secret',
  'token',
  'tokenhash',
  'token_hash',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
  'resettoken',
  'reset_token',
  'invitetoken',
  'invite_token',
  'challengetoken',
  'challenge_token',
  'magiclink',
  'magic_link',
  'totpsecret',
  'totp_secret',
  'totp_encryption_key',
  'recoverycode',
  'recovery_code',
  'secret_encrypted',
  'idtoken',
  'id_token',
  'csrf',
  'csrftoken',
  'csrf_token',
  'authorization',
  'proxyauthorization',
  'cookie',
  'setcookie',
  'apikey',
  'api_key',
  'privatekey',
  'private_key',
  'clientsecret',
  'client_secret',
  'connectionstring',
  'connection_string',
  'databaseurl',
  'database_url',
  'directurl',
  'direct_url',
  'servicerole',
  'service_role',
  'creditcard',
  'cardnumber',
  'card_number',
  'cvv',
  'cvc',
  'ssn',
  'pin',
  'otp',
  'phone',
  'phonenumber',
  'phone_number',
  'email',
  'address',
];

const ANSI_ESCAPE_REGEX = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;
const CONTROL_CHARS_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
const NEWLINE_REGEX = /[\r\n]+/g;

const INLINE_SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]'],
  [/Basic\s+[A-Za-z0-9+/=]+/gi, 'Basic [REDACTED]'],
  [/sb_secret_[A-Za-z0-9_-]+/g, 'sb_secret_[REDACTED]'],
  [/eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/g, '[REDACTED_JWT]'],
  [/postgres(?:ql)?:\/\/[^:\s]+:[^@\s]+@[^\s"']+/gi, 'postgresql://[REDACTED]@[REDACTED]'],
  [/([?&](?:token|key|secret|password|apikey|api_key)=)[^&\s]+/gi, '$1[REDACTED]'],
];

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9_]/g, '');
}

export function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key);
  const compact = normalized.replace(/_/g, '');

  return SENSITIVE_KEY_PATTERNS.some((pattern) => {
    const compactPattern = pattern.replace(/_/g, '');
    return (
      normalized === pattern ||
      compact === compactPattern ||
      compact.includes(compactPattern)
    );
  });
}

export function detectLogInjection(input: string): boolean {
  return /[\r\n\x00]/.test(input) || /\x1B\[/.test(input);
}

/**
 * Strips CR/LF, null bytes, and ANSI escape sequences to prevent log injection,
 * and masks embedded credential patterns (Bearer tokens, JWTs, Postgres URLs).
 */
export function sanitizeString(input: string, maxLength = 2000): string {
  let clean = input
    .replace(ANSI_ESCAPE_REGEX, '')
    .replace(NEWLINE_REGEX, ' ')
    .replace(CONTROL_CHARS_REGEX, '')
    .trim();

  for (const [pattern, replacement] of INLINE_SECRET_PATTERNS) {
    clean = clean.replace(pattern, replacement);
  }

  if (clean.length > maxLength) {
    return `${clean.slice(0, maxLength)}...[truncated]`;
  }

  return clean;
}

export function sanitizeError(
  error: unknown,
  includeStack = true,
): SanitizedErrorInfo {
  if (error instanceof Error) {
    const errWithCode = error as Error & { code?: unknown };
    return {
      name: sanitizeString(error.name || 'Error', 120),
      message: sanitizeString(error.message || 'Unknown error', 1000),
      ...(includeStack && error.stack
        ? { stack: sanitizeString(error.stack, 4000) }
        : {}),
      ...(typeof errWithCode.code === 'string'
        ? { code: sanitizeString(errWithCode.code, 80) }
        : {}),
    };
  }

  if (typeof error === 'string') {
    return {
      name: 'Error',
      message: sanitizeString(error, 1000),
    };
  }

  return {
    name: 'UnknownError',
    message: 'An unexpected non-Error value was thrown',
  };
}

export function sanitizeValue(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>(),
): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value === 'string') {
    return sanitizeString(value);
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'bigint') {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value instanceof Error) {
    return sanitizeError(value, true);
  }

  if (typeof value !== 'object') {
    return String(value);
  }

  if (depth >= 6) {
    return '[MAX_DEPTH_EXCEEDED]';
  }

  if (seen.has(value)) {
    return '[CIRCULAR_REFERENCE]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => sanitizeValue(item, depth + 1, seen));
  }

  const result: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    const safeKey = sanitizeString(key, 120);
    if (isSensitiveKey(key)) {
      result[safeKey] = REDACTED;
    } else {
      result[safeKey] = sanitizeValue(val, depth + 1, seen);
    }
  }

  return result;
}

export function sanitizeHeaders(
  headers: Record<string, string | string[] | undefined>,
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};

  for (const [rawKey, rawValue] of Object.entries(headers)) {
    const key = rawKey.toLowerCase();
    if (isSensitiveKey(key)) {
      sanitized[key] = REDACTED;
      continue;
    }

    if (Array.isArray(rawValue)) {
      sanitized[key] = rawValue.slice(0, 10).map((item) => sanitizeString(item, 500));
    } else if (typeof rawValue === 'string') {
      sanitized[key] = sanitizeString(rawValue, 500);
    }
  }

  return sanitized;
}

export function sanitizeMetadata(
  metadata: Record<string, unknown> | undefined | null,
): Record<string, unknown> {
  if (!metadata || typeof metadata !== 'object') {
    return {};
  }
  const sanitized = sanitizeValue(metadata);
  return typeof sanitized === 'object' && sanitized !== null && !Array.isArray(sanitized)
    ? (sanitized as Record<string, unknown>)
    : {};
}
