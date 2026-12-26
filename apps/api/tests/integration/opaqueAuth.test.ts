import '../setupTestEnv.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import {
  dbLogTransport,
  setLogPersistenceAdapter,
  type ApplicationLogRecord,
  type AuditLogRecord,
  type LogPersistenceAdapter,
  type SecurityEventRecord,
} from '../../src/logging/index.js';
import { setTokenVerifier } from '../../src/middleware/authMiddleware.js';
import { hashOpaqueToken } from '../../src/modules/auth/auth.crypto.js';
import { setAuthRepository } from '../../src/modules/auth/auth.repository.js';
import { InMemoryAuthRepository } from '../helpers/inMemoryAuthRepository.js';

class InMemoryLogCapture implements LogPersistenceAdapter {
  public appLogs: ApplicationLogRecord[] = [];
  public auditLogs: AuditLogRecord[] = [];
  public securityEvents: SecurityEventRecord[] = [];

  async insertApplicationLogs(records: ApplicationLogRecord[]) {
    this.appLogs.push(...records);
  }
  async insertAuditLogs(records: AuditLogRecord[]) {
    this.auditLogs.push(...records);
  }
  async insertSecurityEvents(records: SecurityEventRecord[]) {
    this.securityEvents.push(...records);
  }
  async queryApplicationLogs(filters: any) {
    return { items: this.appLogs, page: filters.page, pageSize: filters.pageSize, total: this.appLogs.length };
  }
  async queryErrorLogs(filters: any) {
    return { items: this.appLogs, page: filters.page, pageSize: filters.pageSize, total: this.appLogs.length };
  }
  async queryAuditLogs(filters: any) {
    return { items: this.auditLogs, page: filters.page, pageSize: filters.pageSize, total: this.auditLogs.length };
  }
  async querySecurityEvents(filters: any) {
    return { items: this.securityEvents, page: filters.page, pageSize: filters.pageSize, total: this.securityEvents.length };
  }
}

describe('Opaque Token Authentication & RBAC Integration Suite', () => {
  let repo: InMemoryAuthRepository;
  let logs: InMemoryLogCapture;
  const app = createApp({ enableRateLimit: false });

  const originalBootstrapSecret = env.SUPER_ADMIN_BOOTSTRAP_SECRET;
  const originalExposeReset = env.AUTH_EXPOSE_RESET_TOKEN_IN_RESPONSE;
  const originalMaxAttempts = env.AUTH_MAX_FAILED_LOGIN_ATTEMPTS;

  beforeEach(() => {
    repo = new InMemoryAuthRepository();
    logs = new InMemoryLogCapture();
    setAuthRepository(repo);
    setLogPersistenceAdapter(logs);
    setTokenVerifier(null); // Always exercise the real opaque token DB verifier!
    env.SUPER_ADMIN_BOOTSTRAP_SECRET = 'bootstrap-test-secret-key-123456';
    env.AUTH_EXPOSE_RESET_TOKEN_IN_RESPONSE = true;
    env.AUTH_MAX_FAILED_LOGIN_ATTEMPTS = 3;
  });

  afterEach(async () => {
    await dbLogTransport.flush();
    setAuthRepository(null);
    setLogPersistenceAdapter(null);
    setTokenVerifier(null);
    env.SUPER_ADMIN_BOOTSTRAP_SECRET = originalBootstrapSecret;
    env.AUTH_EXPOSE_RESET_TOKEN_IN_RESPONSE = originalExposeReset;
    env.AUTH_MAX_FAILED_LOGIN_ATTEMPTS = originalMaxAttempts;
  });

  async function signupAndLogin(role: 'user' | 'buyer' | 'seller', email: string, phone: string) {
    const signup = await request(app)
      .post(`/api/v1/auth/signup/${role}`)
      .send({
        fullName: `Test ${role}`,
        email,
        phoneNumber: phone,
        password: 'SecurePassword123',
      });
    assert.equal(signup.status, 201);
    assert.equal(signup.body.data.user.role, role.toUpperCase());
    assert.equal(signup.body.data.user.passwordHash, undefined);

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'SecurePassword123' });
    assert.equal(login.status, 200);
    return login.body.data as {
      user: { id: string; role: string; email: string };
      accessToken: string;
      refreshToken: string;
      tokenType: string;
      expiresIn: number;
      refreshExpiresIn: number;
    };
  }

  it('supports public signup for USER, BUYER, SELLER and normalizes emails while hashing tokens', async () => {
    const userRes = await request(app).post('/api/v1/auth/signup/user').send({
      fullName: 'Alice User',
      email: '  ALICE@Example.COM ',
      phoneNumber: '+91 90000-00001',
      password: 'SecurePassword123',
    });
    assert.equal(userRes.status, 201);
    assert.equal(userRes.body.data.user.email, 'alice@example.com');
    assert.equal(userRes.body.data.user.phoneNumber, '+919000000001');
    assert.equal(userRes.body.data.user.role, 'USER');

    const buyer = await signupAndLogin('buyer', 'buyer@example.com', '+919000000002');
    const seller = await signupAndLogin('seller', 'seller@example.com', '+919000000003');
    assert.equal(buyer.user.role, 'BUYER');
    assert.equal(seller.user.role, 'SELLER');

    // Scenario A: opaque tokens have no JWT dots, raw tokens are NOT stored in DB
    assert.equal(buyer.accessToken.split('.').length, 1);
    assert.equal(buyer.refreshToken.split('.').length, 1);
    assert.equal(repo.accessTokens.has(buyer.accessToken), false);
    assert.equal(repo.refreshTokens.has(buyer.refreshToken), false);
    assert.equal(repo.accessTokens.has(hashOpaqueToken(buyer.accessToken)), true);
    assert.equal(repo.refreshTokens.has(hashOpaqueToken(buyer.refreshToken)), true);

    // Ensure logs never leak raw passwords or raw tokens
    await dbLogTransport.flush();
    const serializedLogs = JSON.stringify({
      app: logs.appLogs,
      audit: logs.auditLogs,
      sec: logs.securityEvents,
    });
    assert.equal(serializedLogs.includes('SecurePassword123'), false);
    assert.equal(serializedLogs.includes(buyer.accessToken), false);
    assert.equal(serializedLogs.includes(buyer.refreshToken), false);
  });

  it('blocks duplicate email/phone, invalid email, and public privilege escalation', async () => {
    await signupAndLogin('buyer', 'dup@example.com', '+919111111111');

    // Scenario C: invalid email
    const badEmail = await request(app).post('/api/v1/auth/signup/user').send({
      fullName: 'Bad Email',
      email: 'not-an-email',
      phoneNumber: '+919111111112',
      password: 'SecurePassword123',
    });
    assert.equal(badEmail.status, 400);

    // Scenario D: duplicate email (case-insensitive)
    const dupEmail = await request(app).post('/api/v1/auth/signup/buyer').send({
      fullName: 'Dup Email',
      email: 'DUP@EXAMPLE.COM',
      phoneNumber: '+919111111113',
      password: 'SecurePassword123',
    });
    assert.equal(dupEmail.status, 409);

    // Scenario E: duplicate phone number
    const dupPhone = await request(app).post('/api/v1/auth/signup/seller').send({
      fullName: 'Dup Phone',
      email: 'other@example.com',
      phoneNumber: '+919111111111',
      password: 'SecurePassword123',
    });
    assert.equal(dupPhone.status, 409);

    // Public ADMIN and SUPER_ADMIN signup strictly forbidden
    const adminSignup = await request(app).post('/api/v1/auth/signup/admin').send({
      fullName: 'Evil Admin',
      email: 'evil1@example.com',
      phoneNumber: '+919111111114',
      password: 'SecurePassword123',
    });
    assert.equal(adminSignup.status, 403);

    const superSignup = await request(app).post('/api/v1/auth/signup/super_admin').send({
      fullName: 'Evil Super',
      email: 'evil2@example.com',
      phoneNumber: '+919111111115',
      password: 'SecurePassword123',
    });
    assert.equal(superSignup.status, 403);

    // Role field injection in public signup body blocked
    const injectedRole = await request(app).post('/api/v1/auth/signup/user').send({
      fullName: 'Evil Inject',
      email: 'evil3@example.com',
      phoneNumber: '+919111111116',
      password: 'SecurePassword123',
      role: 'SUPER_ADMIN',
    });
    assert.equal(injectedRole.status, 403);
  });

  it('handles login failures with generic errors and brute-force lockout', async () => {
    await signupAndLogin('user', 'lock@example.com', '+919222222221');

    // Non-existent email returns identical 401 message
    const noUser = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'missing@example.com', password: 'SecurePassword123' });
    assert.equal(noUser.status, 401);

    // Scenario B: wrong password
    const wrong1 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'lock@example.com', password: 'WrongPassword123' });
    assert.equal(wrong1.status, 401);
    assert.equal(wrong1.body.error.message, noUser.body.error.message);

    const wrong2 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'lock@example.com', password: 'WrongPassword123' });
    assert.equal(wrong2.status, 401);

    // 3rd failure locks the account (429)
    const wrong3 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'lock@example.com', password: 'WrongPassword123' });
    assert.equal(wrong3.status, 429);
    assert.equal(wrong3.body.error.code, 'ACCOUNT_LOCKED');

    // Even the right password is blocked while locked
    const blocked = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'lock@example.com', password: 'SecurePassword123' });
    assert.equal(blocked.status, 429);
  });

  it('rotates opaque refresh tokens atomically and revokes family on reuse detection (H, I, J, F, G)', async () => {
    const login = await signupAndLogin('buyer', 'rotate@example.com', '+919333333331');

    // Scenario G: invalid access token
    const invalidAccess = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer sb_at_invalid_fake_token');
    assert.equal(invalidAccess.status, 401);

    // Valid access token works
    const meOk = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.accessToken}`);
    assert.equal(meOk.status, 200);
    assert.equal(meOk.body.data.role, 'BUYER');

    // Scenario H: refresh token rotation
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.refreshToken });
    assert.equal(refreshRes.status, 200);
    const rotated = refreshRes.body.data;
    assert.notEqual(rotated.accessToken, login.accessToken);
    assert.notEqual(rotated.refreshToken, login.refreshToken);

    // Old access token was revoked during rotation
    const oldAccess = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.accessToken}`);
    assert.equal(oldAccess.status, 401);

    // New access token works
    const newAccess = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rotated.accessToken}`);
    assert.equal(newAccess.status, 200);

    // Scenario I: reusing old rotated refresh token triggers reuse detection & revokes entire session
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.refreshToken });
    assert.equal(reuseRes.status, 401);

    // Even the newly rotated access token AND refresh token are now revoked!
    const compromisedAccess = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${rotated.accessToken}`);
    assert.equal(compromisedAccess.status, 401);

    const compromisedRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotated.refreshToken });
    assert.equal(compromisedRefresh.status, 401);

    await dbLogTransport.flush();
    assert.ok(
      logs.securityEvents.some((e) => e.event_type === 'REFRESH_TOKEN_REUSE_DETECTED'),
      'Expected REFRESH_TOKEN_REUSE_DETECTED security event',
    );

    // Scenario F: expired access token
    const login2 = await signupAndLogin('user', 'expire@example.com', '+919333333332');
    const atRecord = repo.accessTokens.get(hashOpaqueToken(login2.accessToken))!;
    atRecord.expiresAt = new Date(Date.now() - 5000).toISOString();
    const expiredAccess = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login2.accessToken}`);
    assert.equal(expiredAccess.status, 401);

    // Scenario J: expired refresh token
    const rtRecord = repo.refreshTokens.get(hashOpaqueToken(login2.refreshToken))!;
    rtRecord.expiresAt = new Date(Date.now() - 5000).toISOString();
    const expiredRefresh = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login2.refreshToken });
    assert.equal(expiredRefresh.status, 401);
  });

  it('supports logout, revoked token rejection, and logout-all across devices (K, L, O)', async () => {
    await request(app).post('/api/v1/auth/signup/buyer').send({
      fullName: 'Multi Device',
      email: 'multi@example.com',
      phoneNumber: '+919444444441',
      password: 'SecurePassword123',
    });

    const dev1 = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'multi@example.com', password: 'SecurePassword123' })
    ).body.data;

    const dev2 = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'multi@example.com', password: 'SecurePassword123' })
    ).body.data;

    const dev3 = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'multi@example.com', password: 'SecurePassword123' })
    ).body.data;

    // Scenario K: logout device 1
    const logout1 = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${dev1.accessToken}`);
    assert.equal(logout1.status, 200);

    // Scenario L: revoked access token fails
    const afterLogout = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${dev1.accessToken}`);
    assert.equal(afterLogout.status, 401);

    // Device 2 still works
    assert.equal(
      (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${dev2.accessToken}`)).status,
      200,
    );

    // Scenario O: logout-all from device 2 revokes device 2 & 3
    const logoutAll = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${dev2.accessToken}`);
    assert.equal(logoutAll.status, 200);
    assert.equal(logoutAll.body.data.sessionsRevoked, 2);

    assert.equal(
      (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${dev2.accessToken}`)).status,
      401,
    );
    assert.equal(
      (await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${dev3.accessToken}`)).status,
      401,
    );
  });

  it('provisions SUPER_ADMIN & ADMIN securely and enforces RBAC boundaries (M, N)', async () => {
    // Wrong bootstrap secret blocked
    const badBoot = await request(app)
      .post('/api/v1/auth/admin/bootstrap')
      .set('X-Bootstrap-Secret', 'wrong-secret-value')
      .send({
        fullName: 'Root Admin',
        email: 'super@example.com',
        phoneNumber: '+919555555551',
        password: 'SecurePassword123',
      });
    assert.equal(badBoot.status, 401);

    // Valid one-time SUPER_ADMIN bootstrap succeeds
    const goodBoot = await request(app)
      .post('/api/v1/auth/admin/bootstrap')
      .set('X-Bootstrap-Secret', env.SUPER_ADMIN_BOOTSTRAP_SECRET!)
      .send({
        fullName: 'Root Admin',
        email: 'super@example.com',
        phoneNumber: '+919555555551',
        password: 'SecurePassword123',
      });
    assert.equal(goodBoot.status, 201);
    assert.equal(goodBoot.body.data.user.role, 'SUPER_ADMIN');

    // Second bootstrap blocked
    const secondBoot = await request(app)
      .post('/api/v1/auth/admin/bootstrap')
      .set('X-Bootstrap-Secret', env.SUPER_ADMIN_BOOTSTRAP_SECRET!)
      .send({
        fullName: 'Second Root',
        email: 'super2@example.com',
        phoneNumber: '+919555555552',
        password: 'SecurePassword123',
      });
    assert.equal(secondBoot.status, 409);

    const superLogin = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'super@example.com', password: 'SecurePassword123' })
    ).body.data;

    // SUPER_ADMIN invites ADMIN
    const inviteRes = await request(app)
      .post('/api/v1/auth/admin/invitations')
      .set('Authorization', `Bearer ${superLogin.accessToken}`)
      .send({ email: 'admin@example.com', role: 'ADMIN' });
    assert.equal(inviteRes.status, 201);

    // ADMIN accepts invitation
    const acceptRes = await request(app).post('/api/v1/auth/admin/invitations/accept').send({
      inviteToken: inviteRes.body.data.inviteToken,
      fullName: 'Platform Admin',
      phoneNumber: '+919555555553',
      password: 'SecurePassword123',
    });
    assert.equal(acceptRes.status, 201);
    assert.equal(acceptRes.body.data.user.role, 'ADMIN');

    const adminLogin = (
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'admin@example.com', password: 'SecurePassword123' })
    ).body.data;

    const buyerLogin = await signupAndLogin('buyer', 'rbac-buyer@example.com', '+919555555554');

    // Scenario M: BUYER accessing ADMIN endpoint -> 403
    const buyerAdminTry = await request(app)
      .get('/api/v1/auth/admin/users')
      .set('Authorization', `Bearer ${buyerLogin.accessToken}`);
    assert.equal(buyerAdminTry.status, 403);

    // ADMIN can list users
    const adminListUsers = await request(app)
      .get('/api/v1/auth/admin/users')
      .set('Authorization', `Bearer ${adminLogin.accessToken}`);
    assert.equal(adminListUsers.status, 200);

    // Scenario N: ADMIN accessing SUPER_ADMIN-only endpoint -> 403
    const adminPromoteTry = await request(app)
      .patch(`/api/v1/auth/admin/users/${buyerLogin.user.id}/role`)
      .set('Authorization', `Bearer ${adminLogin.accessToken}`)
      .send({ role: 'ADMIN' });
    assert.equal(adminPromoteTry.status, 403);

    // ADMIN cannot invite SUPER_ADMIN -> 403
    const adminInviteSuper = await request(app)
      .post('/api/v1/auth/admin/invitations')
      .set('Authorization', `Bearer ${adminLogin.accessToken}`)
      .send({ email: 'fake-super@example.com', role: 'SUPER_ADMIN' });
    assert.equal(adminInviteSuper.status, 403);

    // ADMIN cannot suspend SUPER_ADMIN -> 403
    const adminSuspendSuper = await request(app)
      .patch(`/api/v1/auth/admin/users/${superLogin.user.id}/status`)
      .set('Authorization', `Bearer ${adminLogin.accessToken}`)
      .send({ accountStatus: 'SUSPENDED' });
    assert.equal(adminSuspendSuper.status, 403);

    // SUPER_ADMIN can update buyer's role -> revokes buyer's old sessions
    const superPromote = await request(app)
      .patch(`/api/v1/auth/admin/users/${buyerLogin.user.id}/role`)
      .set('Authorization', `Bearer ${superLogin.accessToken}`)
      .send({ role: 'SELLER' });
    assert.equal(superPromote.status, 200);
    assert.equal(superPromote.body.data.user.role, 'SELLER');

    const buyerOldSession = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${buyerLogin.accessToken}`);
    assert.equal(buyerOldSession.status, 401);
  });

  it('blocks profile role tampering and handles change/forgot/reset password securely', async () => {
    const login = await signupAndLogin('user', 'pwd@example.com', '+919666666661');

    // Profile update rejects role tampering
    const roleTamper = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.accessToken}`)
      .send({ fullName: 'Hacker', role: 'ADMIN' });
    assert.equal(roleTamper.status, 403);

    // Valid profile update works
    const profileOk = await request(app)
      .patch('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.accessToken}`)
      .send({ fullName: 'Updated Name' });
    assert.equal(profileOk.status, 200);
    assert.equal(profileOk.body.data.user.fullName, 'Updated Name');

    // Change password revokes existing sessions
    const changePwd = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${login.accessToken}`)
      .send({ currentPassword: 'SecurePassword123', newPassword: 'NewSecurePassword456' });
    assert.equal(changePwd.status, 200);

    const oldAfterChange = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.accessToken}`);
    assert.equal(oldAfterChange.status, 401);

    // Non-enumerating forgot-password
    const missingForgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'does-not-exist@example.com' });
    const existingForgot = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'pwd@example.com' });
    assert.equal(missingForgot.status, 200);
    assert.equal(existingForgot.status, 200);
    assert.equal(missingForgot.body.message, existingForgot.body.message);

    // Single-use reset password token works once, fails on reuse
    const resetToken = existingForgot.body.data.resetToken;
    const resetOk = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'FinalPassword789' });
    assert.equal(resetOk.status, 200);

    const resetReuse = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken, newPassword: 'AnotherPassword789' });
    assert.equal(resetReuse.status, 400);

    const relogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'pwd@example.com', password: 'FinalPassword789' });
    assert.equal(relogin.status, 200);
  });
});
