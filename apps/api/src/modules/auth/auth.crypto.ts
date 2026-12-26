import crypto from 'node:crypto';
import {
  ACCESS_TOKEN_PREFIX,
  INVITE_TOKEN_PREFIX,
  OPAQUE_TOKEN_BYTES,
  REFRESH_TOKEN_PREFIX,
  RESET_TOKEN_PREFIX,
} from './auth.constants.js';

// OWASP-aligned Argon2id parameters (64 MiB memory, 3 iterations, parallelism 1, 32-byte key)
const ARGON2_MEMORY_KIB = 65536;
const ARGON2_PASSES = 3;
const ARGON2_PARALLELISM = 1;
const ARGON2_TAG_LENGTH = 32;
const ARGON2_SALT_BYTES = 16;

// Memory-hard RFC 7914 scrypt fallback (used only on runtimes without built-in crypto.argon2)
const SCRYPT_N = 32768;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LENGTH = 32;
const SCRYPT_MAXMEM = 128 * 1024 * 1024;

type Argon2Fn = (
  algorithm: 'argon2d' | 'argon2i' | 'argon2id',
  parameters: {
    message: string | Buffer;
    nonce: Buffer;
    parallelism: number;
    tagLength: number;
    memory: number;
    passes: number;
  },
  callback: (err: Error | null, derivedKey: Buffer) => void,
) => void;

function getNativeArgon2(): Argon2Fn | null {
  const candidate = (crypto as unknown as { argon2?: Argon2Fn }).argon2;
  return typeof candidate === 'function' ? candidate : null;
}

function runArgon2id(
  password: string,
  salt: Buffer,
  memory: number,
  passes: number,
  parallelism: number,
  tagLength: number,
): Promise<Buffer> {
  const argon2Fn = getNativeArgon2();
  if (!argon2Fn) {
    throw new Error('Argon2id is not available on this Node.js runtime');
  }
  return new Promise((resolve, reject) => {
    argon2Fn(
      'argon2id',
      {
        message: password,
        nonce: salt,
        memory,
        passes,
        parallelism,
        tagLength,
      },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

function runScrypt(
  password: string,
  salt: Buffer,
  N: number,
  r: number,
  p: number,
  keyLength: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      keyLength,
      { N, r, p, maxmem: SCRYPT_MAXMEM },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

function encodeBase64NoPad(buf: Buffer): string {
  return buf.toString('base64').replace(/=+$/, '');
}

function decodeBase64NoPad(value: string): Buffer {
  return Buffer.from(value, 'base64');
}

/**
 * Hashes a plain-text password using Argon2id (Node 24+ built-in `crypto.argon2`)
 * with automatic fallback to memory-hard `scrypt` on older runtimes (e.g., Node 22).
 * Output is stored in PHC string format.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(ARGON2_SALT_BYTES);

  if (getNativeArgon2()) {
    const hash = await runArgon2id(
      password,
      salt,
      ARGON2_MEMORY_KIB,
      ARGON2_PASSES,
      ARGON2_PARALLELISM,
      ARGON2_TAG_LENGTH,
    );
    return `$argon2id$v=19$m=${ARGON2_MEMORY_KIB},t=${ARGON2_PASSES},p=${ARGON2_PARALLELISM}$${encodeBase64NoPad(salt)}$${encodeBase64NoPad(hash)}`;
  }

  const hash = await runScrypt(password, salt, SCRYPT_N, SCRYPT_R, SCRYPT_P, SCRYPT_KEY_LENGTH);
  return `$scrypt$N=${SCRYPT_N},r=${SCRYPT_R},p=${SCRYPT_P}$${encodeBase64NoPad(salt)}$${encodeBase64NoPad(hash)}`;
}

/**
 * Verifies a plain-text password against a PHC-encoded Argon2id or scrypt hash
 * using constant-time comparison (`crypto.timingSafeEqual`).
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash) {
    return false;
  }

  const parts = storedHash.split('$');
  if (parts.length < 5) {
    return false;
  }

  try {
    if (parts[1] === 'argon2id' && parts.length === 6) {
      if (!getNativeArgon2()) {
        return false;
      }
      const paramStr = parts[3];
      const match = /^m=(\d+),t=(\d+),p=(\d+)$/.exec(paramStr);
      if (!match) return false;
      const memory = Number.parseInt(match[1], 10);
      const passes = Number.parseInt(match[2], 10);
      const parallelism = Number.parseInt(match[3], 10);
      const salt = decodeBase64NoPad(parts[4]);
      const expected = decodeBase64NoPad(parts[5]);
      if (salt.length === 0 || expected.length === 0) return false;

      const actual = await runArgon2id(password, salt, memory, passes, parallelism, expected.length);
      if (actual.length !== expected.length) return false;
      return crypto.timingSafeEqual(actual, expected);
    }

    if (parts[1] === 'scrypt' && parts.length === 5) {
      const paramStr = parts[2];
      const match = /^N=(\d+),r=(\d+),p=(\d+)$/.exec(paramStr);
      if (!match) return false;
      const N = Number.parseInt(match[1], 10);
      const r = Number.parseInt(match[2], 10);
      const p = Number.parseInt(match[3], 10);
      const salt = decodeBase64NoPad(parts[3]);
      const expected = decodeBase64NoPad(parts[4]);
      if (salt.length === 0 || expected.length === 0) return false;

      const actual = await runScrypt(password, salt, N, r, p, expected.length);
      if (actual.length !== expected.length) return false;
      return crypto.timingSafeEqual(actual, expected);
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Generates a cryptographically secure random opaque token with >= 256 bits of entropy.
 * Contains zero user claims, roles, IDs, or readable metadata.
 */
export function generateOpaqueToken(prefix: string, bytes = OPAQUE_TOKEN_BYTES): string {
  if (bytes < 32) {
    throw new Error('Opaque tokens require at least 32 bytes (256 bits) of CSPRNG randomness');
  }
  return `${prefix}${crypto.randomBytes(bytes).toString('base64url')}`;
}

export function generateAccessToken(): string {
  return generateOpaqueToken(ACCESS_TOKEN_PREFIX);
}

export function generateRefreshToken(): string {
  return generateOpaqueToken(REFRESH_TOKEN_PREFIX);
}

export function generatePasswordResetToken(): string {
  return generateOpaqueToken(RESET_TOKEN_PREFIX);
}

export function generateAdminInviteToken(): string {
  return generateOpaqueToken(INVITE_TOKEN_PREFIX);
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Computes the SHA-256 hex digest of an opaque token for persistent storage and lookup.
 * Raw tokens are never stored in the database.
 */
export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

/**
 * Constant-time string comparison for secrets and CSRF tokens.
 */
export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Perform dummy comparison to keep timing behavior uniform
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

// Pre-computed dummy hash used during login for non-existent emails to reduce timing side channels
let dummyHashPromise: Promise<string> | null = null;
export async function verifyDummyPassword(password: string): Promise<void> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword('__sofiya_dummy_timing_defense_password_1!__');
  }
  const dummyHash = await dummyHashPromise;
  await verifyPassword(password, dummyHash);
}
