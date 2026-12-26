import crypto from 'node:crypto';
import { env } from '../../config/env.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_ALLOWED_SKEW_STEPS = 1; // +/- 30s clock skew tolerance

export interface EncryptedTotpSecret {
  secretEncrypted: string;
  secretIv: string;
  secretAuthTag: string;
}

export interface TotpVerifyResult {
  valid: boolean;
  matchedStep: number | null;
  reason?: 'invalid_code' | 'replayed_code';
}

// Ephemeral fallback key ONLY for local dev/test when TOTP_ENCRYPTION_KEY is omitted
let ephemeralDevKey: Buffer | null = null;

function resolveEncryptionKey(): Buffer {
  const raw = env.TOTP_ENCRYPTION_KEY;
  if (raw) {
    // Support 64-char hex directly, otherwise derive a 32-byte key via SHA-256
    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      return Buffer.from(raw, 'hex');
    }
    return crypto.createHash('sha256').update(raw, 'utf8').digest();
  }

  if (env.NODE_ENV === 'production' || env.NODE_ENV === 'staging') {
    throw new Error('TOTP_ENCRYPTION_KEY is required in staging/production environments');
  }

  if (!ephemeralDevKey) {
    ephemeralDevKey = crypto.randomBytes(32);
  }
  return ephemeralDevKey;
}

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[\s=]+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new Error(`Invalid Base32 character: ${ch}`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/**
 * Generates a 160-bit (20-byte) Base32 TOTP shared secret (RFC 4226 / RFC 6238).
 */
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

export function buildOtpAuthUri(accountLabel: string, secretBase32: string, issuer = env.TOTP_ISSUER): string {
  const encodedIssuer = encodeURIComponent(issuer);
  const encodedLabel = encodeURIComponent(`${issuer}:${accountLabel}`);
  return `otpauth://totp/${encodedLabel}?secret=${encodeURIComponent(secretBase32)}&issuer=${encodedIssuer}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD_SECONDS}`;
}

/**
 * Computes RFC 6238 HOTP/TOTP code for a specific 30-second time step.
 */
export function computeTotpAtStep(
  secretBase32: string,
  step: number,
  digits = TOTP_DIGITS,
): string {
  const key = base32Decode(secretBase32);
  const counter = Buffer.alloc(8);
  const bigStep = BigInt(step);
  counter.writeBigUInt64BE(bigStep, 0);

  const hmac = crypto.createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 10 ** digits;
  return String(otp).padStart(digits, '0');
}

export function getCurrentTimeStep(timestampMs = Date.now()): number {
  return Math.floor(timestampMs / 1000 / TOTP_PERIOD_SECONDS);
}

/**
 * Verifies a 6-digit TOTP code with clock skew window and strict replay protection.
 */
export function verifyTotpCode(
  secretBase32: string,
  code: string,
  options: {
    timestampMs?: number;
    lastUsedTimeStep?: number | null;
    allowedSkewSteps?: number;
  } = {},
): TotpVerifyResult {
  const normalized = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) {
    return { valid: false, matchedStep: null, reason: 'invalid_code' };
  }

  const currentStep = getCurrentTimeStep(options.timestampMs);
  const skew = options.allowedSkewSteps ?? TOTP_ALLOWED_SKEW_STEPS;
  const codeBuf = Buffer.from(normalized, 'utf8');

  for (let delta = -skew; delta <= skew; delta += 1) {
    const candidateStep = currentStep + delta;
    if (candidateStep < 0) continue;

    const expected = computeTotpAtStep(secretBase32, candidateStep);
    const expectedBuf = Buffer.from(expected, 'utf8');

    if (expectedBuf.length === codeBuf.length && crypto.timingSafeEqual(expectedBuf, codeBuf)) {
      if (
        options.lastUsedTimeStep !== undefined &&
        options.lastUsedTimeStep !== null &&
        candidateStep <= options.lastUsedTimeStep
      ) {
        return { valid: false, matchedStep: candidateStep, reason: 'replayed_code' };
      }
      return { valid: true, matchedStep: candidateStep };
    }
  }

  return { valid: false, matchedStep: null, reason: 'invalid_code' };
}

/**
 * Encrypts a Base32 TOTP secret at rest using AES-256-GCM.
 */
export function encryptTotpSecret(secretBase32: string): EncryptedTotpSecret {
  const key = resolveEncryptionKey();
  const iv = crypto.randomBytes(12); // 96-bit GCM nonce
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    secretEncrypted: encrypted.toString('base64'),
    secretIv: iv.toString('base64'),
    secretAuthTag: authTag.toString('base64'),
  };
}

/**
 * Decrypts an AES-256-GCM encrypted TOTP secret for verification.
 */
export function decryptTotpSecret(encrypted: EncryptedTotpSecret): string {
  const key = resolveEncryptionKey();
  const iv = Buffer.from(encrypted.secretIv, 'base64');
  const authTag = Buffer.from(encrypted.secretAuthTag, 'base64');
  const ciphertext = Buffer.from(encrypted.secretEncrypted, 'base64');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Generates human-readable one-time backup recovery codes (returned once to user)
 * and SHA-256 hashes for safe storage.
 */
export function generateRecoveryCodes(count = 8): { rawCodes: string[]; hashedCodes: string[] } {
  const rawCodes: string[] = [];
  const hashedCodes: string[] = [];

  for (let i = 0; i < count; i += 1) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    const formatted = `${raw.slice(0, 5)}-${raw.slice(5, 10)}`;
    rawCodes.push(formatted);
    hashedCodes.push(hashRecoveryCode(formatted));
  }

  return { rawCodes, hashedCodes };
}

export function hashRecoveryCode(code: string): string {
  const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}
