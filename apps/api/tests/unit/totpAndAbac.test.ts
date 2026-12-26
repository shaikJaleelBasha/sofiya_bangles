import '../setupTestEnv.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateAbacPolicy } from '../../src/modules/auth/abac.policy.js';
import {
  base32Decode,
  base32Encode,
  buildOtpAuthUri,
  computeTotpAtStep,
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  getCurrentTimeStep,
  hashRecoveryCode,
  verifyTotpCode,
} from '../../src/modules/auth/totp.service.js';

describe('TOTP MFA & AES-256-GCM Unit Suite', () => {
  it('encodes and decodes Base32 accurately', () => {
    const raw = Buffer.from('12345678901234567890', 'utf8');
    const b32 = base32Encode(raw);
    assert.equal(b32, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    assert.deepEqual(base32Decode(b32), raw);
  });

  it('computes and verifies RFC 6238 TOTP codes with skew tolerance and anti-replay', () => {
    const secret = generateTotpSecret();
    const nowMs = Date.now();
    const step = getCurrentTimeStep(nowMs);
    const code = computeTotpAtStep(secret, step);
    assert.match(code, /^\d{6}$/);

    // Valid live code
    const ok = verifyTotpCode(secret, code, { timestampMs: nowMs });
    assert.equal(ok.valid, true);
    assert.equal(ok.matchedStep, step);

    // Replay of same step MUST fail
    const replayed = verifyTotpCode(secret, code, { timestampMs: nowMs, lastUsedTimeStep: step });
    assert.equal(replayed.valid, false);
    assert.equal(replayed.reason, 'replayed_code');

    // Wrong code fails
    const bad = verifyTotpCode(secret, '000000' === code ? '111111' : '000000', { timestampMs: nowMs });
    assert.equal(bad.valid, false);

    // otpauth URI format
    const uri = buildOtpAuthUri('root_admin', secret, 'Sofiya Bangles');
    assert.ok(uri.startsWith('otpauth://totp/'));
    assert.ok(uri.includes('secret='));
  });

  it('encrypts TOTP secrets with AES-256-GCM and rejects tampering', () => {
    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(secret);
    assert.notEqual(encrypted.secretEncrypted, secret);
    assert.equal(decryptTotpSecret(encrypted), secret);

    assert.throws(() =>
      decryptTotpSecret({
        ...encrypted,
        secretAuthTag: Buffer.alloc(16, 0).toString('base64'),
      }),
    );
  });

  it('generates unique recovery codes and hashes them deterministically', () => {
    const { rawCodes, hashedCodes } = generateRecoveryCodes(8);
    assert.equal(rawCodes.length, 8);
    assert.equal(hashedCodes.length, 8);
    assert.equal(hashedCodes[0], hashRecoveryCode(rawCodes[0]));
    assert.equal(hashedCodes[0], hashRecoveryCode(rawCodes[0].toLowerCase().replace('-', '')));
  });
});

describe('ABAC Policy Engine Unit Suite', () => {
  const superAdmin = { id: 'sa-1', role: 'SUPER_ADMIN', accountStatus: 'ACTIVE', onboardingStatus: 'COMPLETED', mfaVerified: true };
  const admin1 = { id: 'a-1', role: 'ADMIN', accountStatus: 'ACTIVE', onboardingStatus: 'COMPLETED', mfaVerified: true, ownedStoreIds: ['store-a1'] };
  const adminNoMfa = { id: 'a-2', role: 'ADMIN', accountStatus: 'ACTIVE', onboardingStatus: 'PENDING_TOTP', mfaVerified: false, ownedStoreIds: ['store-a2'] };
  const user = { id: 'u-1', role: 'USER', accountStatus: 'ACTIVE', onboardingStatus: 'COMPLETED', mfaVerified: false };

  it('enforces strict product ownership (even SUPER_ADMIN cannot edit/delete ADMIN products)', () => {
    assert.equal(evaluateAbacPolicy(admin1, 'product:create', { storeId: 'store-a1', storeOwnerUserId: 'a-1', storeStatus: 'ACTIVE' }).allowed, true);
    assert.equal(evaluateAbacPolicy(admin1, 'product:create', { storeId: 'store-a2', storeOwnerUserId: 'a-2', storeStatus: 'ACTIVE' }).allowed, false);
    assert.equal(evaluateAbacPolicy(admin1, 'product:delete', { ownerUserId: 'a-1' }).allowed, true);
    assert.equal(evaluateAbacPolicy(admin1, 'product:delete', { ownerUserId: 'sa-1' }).allowed, false);
    assert.equal(evaluateAbacPolicy(superAdmin, 'product:delete', { ownerUserId: 'a-1' }).allowed, false);
    assert.equal(evaluateAbacPolicy(superAdmin, 'product:delete', { ownerUserId: 'sa-1' }).allowed, true);
    assert.equal(evaluateAbacPolicy(user, 'product:create', { storeId: 'store-a1' }).allowed, false);
  });

  it('blocks privileged actions without MFA verification or completed onboarding', () => {
    assert.equal(evaluateAbacPolicy(adminNoMfa, 'product:create', { storeId: 'store-a2', storeOwnerUserId: 'a-2' }).allowed, false);
    assert.equal(evaluateAbacPolicy({ ...superAdmin, mfaVerified: false }, 'admin:onboard', { targetRole: 'ADMIN' }).allowed, false);
    assert.equal(evaluateAbacPolicy(superAdmin, 'admin:onboard', { targetRole: 'ADMIN' }).allowed, true);
    assert.equal(evaluateAbacPolicy(admin1, 'admin:onboard', { targetRole: 'ADMIN' }).allowed, false);
  });

  it('allows USER to read PUBLISHED products but blocks DRAFT products owned by others', () => {
    assert.equal(evaluateAbacPolicy(user, 'product:read', { productStatus: 'PUBLISHED', storeStatus: 'ACTIVE' }).allowed, true);
    assert.equal(evaluateAbacPolicy(user, 'product:read', { productStatus: 'DRAFT', ownerUserId: 'a-1' }).allowed, false);
    assert.equal(evaluateAbacPolicy(admin1, 'product:read', { productStatus: 'DRAFT', ownerUserId: 'a-1' }).allowed, true);
  });
});
