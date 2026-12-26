import '../setupTestEnv.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  generateAccessToken,
  generateOpaqueToken,
  generateRefreshToken,
  hashOpaqueToken,
  hashPassword,
  timingSafeStringEqual,
  verifyPassword,
} from '../../src/modules/auth/auth.crypto.js';
import {
  detectPrivilegeEscalationFields,
  normalizeEmail,
  normalizePhoneNumber,
  signupSchema,
} from '../../src/modules/auth/auth.validation.js';
import {
  getPermissionsForRole,
  normalizeRole,
} from '../../src/modules/auth/auth.constants.js';

describe('Opaque Auth Crypto & Validation Unit Suite', () => {
  it('hashes passwords securely in PHC format and verifies with constant-time compare', async () => {
    const hash1 = await hashPassword('SecurePassword123');
    const hash2 = await hashPassword('SecurePassword123');

    assert.ok(hash1.startsWith('$argon2id$') || hash1.startsWith('$scrypt$'));
    assert.notEqual(hash1, hash2, 'Each password hash must use a unique random salt');
    assert.equal(hash1.includes('SecurePassword123'), false);

    assert.equal(await verifyPassword('SecurePassword123', hash1), true);
    assert.equal(await verifyPassword('WrongPassword123', hash1), false);
    assert.equal(await verifyPassword('', hash1), false);
    assert.equal(await verifyPassword('SecurePassword123', 'not-a-valid-hash'), false);
  });

  it('generates unique 256-bit CSPRNG opaque tokens without JWT structure or embedded claims', () => {
    const access1 = generateAccessToken();
    const access2 = generateAccessToken();
    const refresh1 = generateRefreshToken();

    assert.notEqual(access1, access2);
    assert.ok(access1.startsWith('sb_at_'));
    assert.ok(refresh1.startsWith('sb_rt_'));
    assert.equal(access1.split('.').length, 1, 'Opaque token must never be a dot-separated JWT');
    assert.equal(refresh1.split('.').length, 1, 'Opaque refresh token must never be a JWT');
    assert.ok(access1.length >= 48);

    const hashA = hashOpaqueToken(access1);
    const hashB = hashOpaqueToken(access1);
    assert.equal(hashA, hashB);
    assert.match(hashA, /^[0-9a-f]{64}$/);
    assert.notEqual(hashA, access1);

    assert.throws(() => generateOpaqueToken('sb_', 16));
  });

  it('performs constant-time secret comparison safely', () => {
    assert.equal(timingSafeStringEqual('super-secret-value', 'super-secret-value'), true);
    assert.equal(timingSafeStringEqual('super-secret-value', 'super-secret-valuX'), false);
    assert.equal(timingSafeStringEqual('short', 'much-longer-value'), false);
  });

  it('normalizes email and phone numbers and enforces strict password/input validation', () => {
    assert.equal(normalizeEmail('  John.Doe@Example.COM  '), 'john.doe@example.com');
    assert.equal(normalizePhoneNumber('+91 98765-43210'), '+919876543210');

    const parsed = signupSchema.parse({
      fullName: '  John Doe  ',
      email: '  JOHN@Example.COM ',
      phoneNumber: '+91 98765-43210',
      password: 'SecurePassword123',
    });

    assert.equal(parsed.fullName, 'John Doe');
    assert.equal(parsed.email, 'john@example.com');
    assert.equal(parsed.phoneNumber, '+919876543210');

    assert.throws(() =>
      signupSchema.parse({
        fullName: 'John',
        email: 'bad-email',
        phoneNumber: '+919876543210',
        password: 'SecurePassword123',
      }),
    );

    assert.throws(() =>
      signupSchema.parse({
        fullName: 'John',
        email: 'john@example.com',
        phoneNumber: '+919876543210',
        password: 'weak',
      }),
    );

    // Reject injected privileged fields
    assert.throws(() =>
      signupSchema.parse({
        fullName: 'John',
        email: 'john@example.com',
        phoneNumber: '+919876543210',
        password: 'SecurePassword123',
        role: 'SUPER_ADMIN',
      }),
    );

    assert.deepEqual(
      detectPrivilegeEscalationFields({ fullName: 'John', role: 'ADMIN', emailVerified: true }),
      ['role', 'emailVerified'],
    );
  });

  it('maps all five platform roles and legacy aliases with least-privilege permissions', () => {
    assert.equal(normalizeRole('customer'), 'BUYER');
    assert.equal(normalizeRole('admin'), 'ADMIN');
    assert.equal(normalizeRole('super_admin'), 'SUPER_ADMIN');
    assert.equal(normalizeRole('SELLER'), 'SELLER');
    assert.equal(normalizeRole('USER'), 'USER');

    assert.equal(getPermissionsForRole('BUYER').includes('roles:manage'), false);
    assert.equal(getPermissionsForRole('BUYER').includes('products:create:own'), false);
    assert.equal(getPermissionsForRole('SELLER').includes('users:manage'), false);
    assert.equal(getPermissionsForRole('ADMIN').includes('roles:manage'), false);
    assert.equal(getPermissionsForRole('SUPER_ADMIN').includes('roles:manage'), true);
    assert.equal(getPermissionsForRole('SUPER_ADMIN').includes('system:configure'), true);
  });
});
