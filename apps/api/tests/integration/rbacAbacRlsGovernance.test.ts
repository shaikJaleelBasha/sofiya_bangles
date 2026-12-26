import '../setupTestEnv.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { setTokenVerifier } from '../../src/middleware/authMiddleware.js';
import { setAuthRepository } from '../../src/modules/auth/auth.repository.js';
import { setGovernanceRepository } from '../../src/modules/auth/governance.repository.js';
import { computeTotpAtStep, getCurrentTimeStep } from '../../src/modules/auth/totp.service.js';
import { setCatalogRepository } from '../../src/modules/catalog/catalog.repository.js';
import { InMemoryAuthRepository } from '../helpers/inMemoryAuthRepository.js';
import {
  InMemoryCatalogRepository,
  InMemoryGovernanceRepository,
} from '../helpers/inMemoryGovernanceAndCatalog.js';

describe('3-Role RBAC + ABAC + TOTP + Magic-Link Onboarding + Ownership Integration Suite', () => {
  const app = createApp({ enableRateLimit: false });
  let authRepo: InMemoryAuthRepository;
  let govRepo: InMemoryGovernanceRepository;
  let catalogRepo: InMemoryCatalogRepository;

  const origSecret = env.SUPER_ADMIN_BOOTSTRAP_SECRET;
  const origExposeMagic = env.AUTH_EXPOSE_MAGIC_LINK_IN_RESPONSE;

  beforeEach(() => {
    authRepo = new InMemoryAuthRepository();
    govRepo = new InMemoryGovernanceRepository(authRepo);
    catalogRepo = new InMemoryCatalogRepository(authRepo, govRepo);
    setAuthRepository(authRepo);
    setGovernanceRepository(govRepo);
    setCatalogRepository(catalogRepo);
    setTokenVerifier(null);
    env.SUPER_ADMIN_BOOTSTRAP_SECRET = 'super-secret-bootstrap-key-12345';
    env.AUTH_EXPOSE_MAGIC_LINK_IN_RESPONSE = true;
  });

  afterEach(() => {
    setAuthRepository(null);
    setGovernanceRepository(null);
    setCatalogRepository(null);
    setTokenVerifier(null);
    env.SUPER_ADMIN_BOOTSTRAP_SECRET = origSecret;
    env.AUTH_EXPOSE_MAGIC_LINK_IN_RESPONSE = origExposeMagic;
  });

  it('runs the full SUPER_ADMIN -> TOTP -> Magic-Link ADMIN -> Stores/Products Ownership -> USER Catalog flow', async () => {
    // 1. Bootstrap single SUPER_ADMIN (starts PENDING_TOTP)
    const saBoot = await request(app)
      .post('/api/v1/auth/super-admin/bootstrap')
      .set('X-Bootstrap-Secret', env.SUPER_ADMIN_BOOTSTRAP_SECRET!)
      .send({
        fullName: 'Sofiya Root',
        username: 'sofiya_root',
        email: 'root@sofiya.app',
        password: 'SuperPassword123',
      });
    assert.equal(saBoot.status, 201);
    const saSetupAT = saBoot.body.data.accessToken as string;
    assert.equal(saBoot.body.data.mfaVerified, false);

    // 2. Strictly ONE SUPER_ADMIN allowed
    const secondBoot = await request(app)
      .post('/api/v1/auth/super-admin/bootstrap')
      .set('X-Bootstrap-Secret', env.SUPER_ADMIN_BOOTSTRAP_SECRET!)
      .send({
        fullName: 'Duplicate Root',
        username: 'root2',
        email: 'root2@sofiya.app',
        password: 'SuperPassword123',
      });
    assert.equal(secondBoot.status, 409);

    // 3. SUPER_ADMIN blocked from inviting ADMIN until TOTP MFA is verified
    const preMfaInvite = await request(app)
      .post('/api/v1/auth/super-admin/admins/invite')
      .set('Authorization', `Bearer ${saSetupAT}`)
      .send({ fullName: 'Blocked', email: 'blocked@sofiya.app' });
    assert.equal(preMfaInvite.status, 403);

    // 4. SUPER_ADMIN enrolls & verifies TOTP
    const saTotpSetup = await request(app)
      .post('/api/v1/auth/totp/setup')
      .set('Authorization', `Bearer ${saSetupAT}`);
    assert.equal(saTotpSetup.status, 200);
    const saSecret = saTotpSetup.body.data.secret as string;
    const saRecovery = saTotpSetup.body.data.recoveryCodes[0] as string;
    const step0 = getCurrentTimeStep();
    const saCode0 = computeTotpAtStep(saSecret, step0);

    const saVerify = await request(app)
      .post('/api/v1/auth/totp/verify-setup')
      .set('Authorization', `Bearer ${saSetupAT}`)
      .send({ code: saCode0 });
    assert.equal(saVerify.status, 200);
    assert.equal(saVerify.body.data.totpEnabled, true);
    assert.equal(saVerify.body.data.mfaVerified, true);

    // 5. SUPER_ADMIN 2-step MFA login using username + recovery code
    const saLoginStep1 = await request(app)
      .post('/api/v1/auth/login/mfa')
      .send({ identifier: 'sofiya_root', password: 'SuperPassword123' });
    assert.equal(saLoginStep1.status, 200);
    assert.equal(saLoginStep1.body.data.mfaRequired, true);
    const saChallenge = saLoginStep1.body.data.challengeToken as string;

    const saLoginStep2 = await request(app)
      .post('/api/v1/auth/login/totp')
      .send({ challengeToken: saChallenge, recoveryCode: saRecovery });
    assert.equal(saLoginStep2.status, 200);
    assert.equal(saLoginStep2.body.data.mfaVerified, true);
    const saAT = saLoginStep2.body.data.accessToken as string;

    // 6. SUPER_ADMIN creates own store & product
    const saStore = (
      await request(app)
        .post('/api/v1/stores')
        .set('Authorization', `Bearer ${saAT}`)
        .send({ name: 'Sofiya Flagship' })
    ).body.data.store;

    const saProduct = (
      await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${saAT}`)
        .send({ storeId: saStore.id, name: 'Royal Bridal Chuda', price: 4500, stockQuantity: 10 })
    ).body.data.product;
    assert.equal(saProduct.ownerUserId, saBoot.body.data.user.id);

    // 7. SUPER_ADMIN invites ADMIN #1 via passwordless Magic Link
    const invite1 = await request(app)
      .post('/api/v1/auth/super-admin/admins/invite')
      .set('Authorization', `Bearer ${saAT}`)
      .send({ fullName: 'Anita Admin', email: 'anita@sofiya.app', storeName: 'Anita Bangles' });
    assert.equal(invite1.status, 201);
    const mlToken1 = invite1.body.data.token as string;
    const admin1StoreId = invite1.body.data.storeId as string;
    assert.ok(mlToken1);

    // 8. ADMIN #1 verifies magic link and sets username + password on credentials page
    const verifyMl = await request(app)
      .get(`/api/v1/auth/admin/onboarding/verify?token=${encodeURIComponent(mlToken1)}`);
    assert.equal(verifyMl.status, 200);
    assert.equal(verifyMl.body.data.email, 'anita@sofiya.app');

    const complete1 = await request(app)
      .post('/api/v1/auth/admin/onboarding/complete')
      .send({ token: mlToken1, username: 'anita_store', password: 'AdminPassword123' });
    assert.equal(complete1.status, 200);
    const admin1AT = complete1.body.data.accessToken as string;

    // Magic link CANNOT be reused
    const reuseMl = await request(app)
      .post('/api/v1/auth/admin/onboarding/complete')
      .send({ token: mlToken1, username: 'anita_dupe', password: 'AdminPassword123' });
    assert.equal(reuseMl.status, 400);

    // ADMIN #1 sets up & verifies TOTP
    const a1Totp = await request(app)
      .post('/api/v1/auth/totp/setup')
      .set('Authorization', `Bearer ${admin1AT}`);
    const a1Code = computeTotpAtStep(a1Totp.body.data.secret, getCurrentTimeStep());
    assert.equal(
      (
        await request(app)
          .post('/api/v1/auth/totp/verify-setup')
          .set('Authorization', `Bearer ${admin1AT}`)
          .send({ code: a1Code })
      ).status,
      200,
    );

    // 9. ADMIN #1 adds product in OWN store (allowed!)
    const a1ProductRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${admin1AT}`)
      .send({ storeId: admin1StoreId, name: 'Kundan Gold Set', price: 2200, stockQuantity: 15 });
    assert.equal(a1ProductRes.status, 201);
    const a1Product = a1ProductRes.body.data.product;

    // 10. Strict ABAC Ownership Tests:
    // ADMIN #1 CANNOT add product into SUPER_ADMIN's store
    assert.equal(
      (
        await request(app)
          .post('/api/v1/products')
          .set('Authorization', `Bearer ${admin1AT}`)
          .send({ storeId: saStore.id, name: 'Hijack Item', price: 100 })
      ).status,
      403,
    );

    // ADMIN #1 CANNOT delete SUPER_ADMIN's product
    assert.equal(
      (
        await request(app)
          .delete(`/api/v1/products/${saProduct.id}`)
          .set('Authorization', `Bearer ${admin1AT}`)
      ).status,
      403,
    );

    // SUPER_ADMIN CANNOT delete ADMIN #1's product (strict own-ownership rule!)
    assert.equal(
      (
        await request(app)
          .delete(`/api/v1/products/${a1Product.id}`)
          .set('Authorization', `Bearer ${saAT}`)
      ).status,
      403,
    );

    // ADMIN #1 CANNOT list or onboard other admins
    assert.equal(
      (
        await request(app)
          .get('/api/v1/auth/super-admin/admins')
          .set('Authorization', `Bearer ${admin1AT}`)
      ).status,
      403,
    );

    // 11. USER registers, logs in (no TOTP needed), views product listing WITH owner details
    assert.equal(
      (
        await request(app).post('/api/v1/auth/signup/user').send({
          fullName: 'Riya User',
          email: 'riya@example.com',
          phoneNumber: '+919876543210',
          password: 'UserPassword123',
        })
      ).status,
      201,
    );

    const userLogin = await request(app)
      .post('/api/v1/auth/login/mfa')
      .send({ identifier: 'riya@example.com', password: 'UserPassword123' });
    assert.equal(userLogin.status, 200);
    assert.equal(userLogin.body.data.mfaRequired, false);
    const userAT = userLogin.body.data.accessToken as string;

    const listRes = await request(app)
      .get('/api/v1/products')
      .set('Authorization', `Bearer ${userAT}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.products.length, 2);

    const detailRes = await request(app)
      .get(`/api/v1/products/${a1Product.id}`)
      .set('Authorization', `Bearer ${userAT}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.product.owner.role, 'ADMIN');
    assert.equal(detailRes.body.data.product.owner.username, 'anita_store');
    assert.equal(detailRes.body.data.product.store.name, 'Anita Bangles');
    assert.equal(detailRes.body.data.product.owner.passwordHash, undefined);

    const saDetailRes = await request(app)
      .get(`/api/v1/products/${saProduct.id}`)
      .set('Authorization', `Bearer ${userAT}`);
    assert.equal(saDetailRes.body.data.product.owner.role, 'SUPER_ADMIN');
    assert.equal(saDetailRes.body.data.product.store.name, 'Sofiya Flagship');

    // USER cannot create/delete products
    assert.equal(
      (
        await request(app)
          .delete(`/api/v1/products/${a1Product.id}`)
          .set('Authorization', `Bearer ${userAT}`)
      ).status,
      403,
    );

    // 12. SUPER_ADMIN suspends ADMIN #1 -> active session revoked immediately!
    const suspendRes = await request(app)
      .patch(`/api/v1/auth/super-admin/admins/${invite1.body.data.adminUserId}/status`)
      .set('Authorization', `Bearer ${saAT}`)
      .send({ accountStatus: 'SUSPENDED' });
    assert.equal(suspendRes.status, 200);

    assert.equal(
      (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${admin1AT}`)).status,
      401,
    );
  });
});
