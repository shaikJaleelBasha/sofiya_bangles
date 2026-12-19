import '../setupTestEnv.js';
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import request from 'supertest';
import { createApp, resolveExpressTrustProxy } from '../../src/app.js';
import { loadEnvConfig } from '../../src/config/env.js';
import {
  DatabaseError,
  dbLogTransport,
  setLogPersistenceAdapter,
  type ApplicationLogRecord,
  type AuditLogRecord,
  type LogPersistenceAdapter,
  type SecurityEventRecord,
} from '../../src/logging/index.js';
import { setTokenVerifier } from '../../src/middleware/authMiddleware.js';
import { authService } from '../../src/modules/auth/auth.service.js';

class InMemoryLogStore implements LogPersistenceAdapter {
  public appLogs: ApplicationLogRecord[] = [];
  public auditLogs: AuditLogRecord[] = [];
  public securityEvents: SecurityEventRecord[] = [];
  public failWrites = false;

  async insertApplicationLogs(records: ApplicationLogRecord[]): Promise<void> {
    if (this.failWrites) throw new Error('Simulated DB outage');
    this.appLogs.push(...records);
  }

  async insertAuditLogs(records: AuditLogRecord[]): Promise<void> {
    if (this.failWrites) throw new Error('Simulated DB outage');
    this.auditLogs.push(...records);
  }

  async insertSecurityEvents(records: SecurityEventRecord[]): Promise<void> {
    if (this.failWrites) throw new Error('Simulated DB outage');
    this.securityEvents.push(...records);
  }

  async queryApplicationLogs(filters: any) {
    const filtered = this.appLogs.filter((r) => {
      if (filters.level && r.level !== filters.level) return false;
      if (filters.statusCode !== undefined && r.status_code !== filters.statusCode) return false;
      if (filters.requestId && r.request_id !== filters.requestId) return false;
      if (filters.ipAddress && r.ip_address !== filters.ipAddress) return false;
      if (filters.userId && r.user_id !== filters.userId) return false;
      if (filters.endpoint && !(r.endpoint ?? '').includes(filters.endpoint)) return false;
      return true;
    });
    return { items: filtered, page: filters.page, pageSize: filters.pageSize, total: filtered.length };
  }

  async queryErrorLogs(filters: any) {
    const filtered = this.appLogs.filter((r) => r.level === 'ERROR' || r.level === 'FATAL');
    return { items: filtered, page: filters.page, pageSize: filters.pageSize, total: filtered.length };
  }

  async queryAuditLogs(filters: any) {
    const filtered = this.auditLogs.filter((r) => {
      if (filters.action && r.action !== filters.action) return false;
      if (filters.entityType && r.entity_type !== filters.entityType) return false;
      return true;
    });
    return { items: filtered, page: filters.page, pageSize: filters.pageSize, total: filtered.length };
  }

  async querySecurityEvents(filters: any) {
    const filtered = this.securityEvents.filter((r) => {
      if (filters.eventType && r.event_type !== filters.eventType) return false;
      if (filters.severity && r.severity !== filters.severity) return false;
      return true;
    });
    return { items: filtered, page: filters.page, pageSize: filters.pageSize, total: filtered.length };
  }
}

describe('Logging & Observability Integration Suite', () => {
  let store: InMemoryLogStore;
  const storeId = '11111111-1111-4111-8111-111111111111';
  const variantId = '22222222-2222-4222-8222-222222222222';
  const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const sellerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const customerId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  const app = createApp({
    enableRateLimit: false,
    configureRoutes: (expressApp) => {
      expressApp.get('/test/boom', () => {
        throw new DatabaseError('Primary database pool exhausted', undefined, 'TestRoute');
      });
      expressApp.get('/test/unhandled', () => {
        throw new Error('Unexpected crash with postgresql://postgres:secret@localhost:5432/db');
      });
    },
  });

  beforeEach(() => {
    store = new InMemoryLogStore();
    setLogPersistenceAdapter(store);

    setTokenVerifier(async (token) => {
      if (token === 'admin-token') return { id: adminId, role: 'admin', storeIds: [storeId] };
      if (token === 'seller-token') return { id: sellerId, role: 'seller', storeIds: [storeId] };
      if (token === 'customer-token') return { id: customerId, role: 'customer', storeIds: [] };
      return null;
    });

    authService.setAdapter({
      async signIn({ email, password }) {
        if (email === 'seller@sofiya.app' && password === 'ValidPass123!') {
          return {
            accessToken: 'seller-token',
            refreshToken: 'valid-refresh-token-123',
            userId: sellerId,
            role: 'seller',
          };
        }
        return null;
      },
      async refresh(token) {
        if (token === 'valid-refresh-token-123') {
          return {
            accessToken: 'seller-token-new',
            refreshToken: 'valid-refresh-token-456',
            userId: sellerId,
            role: 'seller',
          };
        }
        return null;
      },
      async signOut() {},
    });
  });

  afterEach(async () => {
    await dbLogTransport.flush();
    setLogPersistenceAdapter(null);
    setTokenVerifier(null);
  });

  it('logs successful API request with requestId, duration, status, UA, and IP', async () => {
    const res = await request(app)
      .get('/api/v1/health')
      .set('User-Agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0 Safari/537.36')
      .set('X-Forwarded-For', '203.0.113.55');

    assert.equal(res.status, 200);
    const requestId = res.headers['x-request-id'];
    assert.ok(requestId);

    await dbLogTransport.flush();

    const httpLog = store.appLogs.find(
      (l) => l.request_id === requestId && l.module_context === 'HttpAccessLogger',
    );
    assert.ok(httpLog);
    assert.equal(httpLog.level, 'INFO');
    assert.equal(httpLog.http_method, 'GET');
    assert.equal(httpLog.endpoint, '/api/v1/health');
    assert.equal(httpLog.status_code, 200);
    assert.equal(httpLog.status_message, 'OK');
    assert.equal(httpLog.outcome, 'success');
    assert.ok((httpLog.duration_ms ?? 0) > 0);
    assert.ok((httpLog.response_size_bytes ?? 0) > 0);
    assert.equal(httpLog.ip_address, '203.0.113.55');
    assert.equal(httpLog.ip_version, 'IPv4');
    assert.equal(httpLog.browser, 'Chrome');
    assert.equal(httpLog.os, 'Windows');
    assert.equal(httpLog.device_type, 'desktop');
  });

  it('logs failed API requests and sanitizes DB credentials from unhandled errors', async () => {
    const res = await request(app).get('/test/unhandled');
    assert.equal(res.status, 500);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'INTERNAL_ERROR');
    assert.equal(JSON.stringify(res.body).includes('secret'), false);

    await dbLogTransport.flush();

    const errLog = store.appLogs.find(
      (l) =>
        l.endpoint === '/test/unhandled' &&
        l.level === 'ERROR' &&
        l.module_context === 'UnhandledRouteError',
    );
    assert.ok(errLog);
    assert.equal((errLog.error_message ?? '').includes('secret'), false);
    assert.equal((errLog.error_message ?? '').includes('postgresql://[REDACTED]@[REDACTED]'), true);

    const dbErrRes = await request(app).get('/test/boom');
    assert.equal(dbErrRes.status, 503);
    assert.equal(dbErrRes.body.error.code, 'DATABASE_ERROR');
  });

  it('keeps API operational when logging database is unavailable', async () => {
    store.failWrites = true;

    const res = await request(app).get('/api/v1/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    await dbLogTransport.flush();
  });

  it('logs authentication lifecycle events (LOGIN_SUCCESS, LOGIN_FAILED, TOKEN_REFRESH, INVALID_REFRESH_TOKEN, LOGOUT)', async () => {
    const failRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'seller@sofiya.app', password: 'WrongPassword!' });
    assert.equal(failRes.status, 401);

    const okRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'seller@sofiya.app', password: 'ValidPass123!' });
    assert.equal(okRes.status, 200);

    const refreshOk = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: 'valid-refresh-token-123' });
    assert.equal(refreshOk.status, 200);

    const refreshBad = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: 'tampered-refresh-token' });
    assert.equal(refreshBad.status, 401);

    const logoutRes = await request(app)
      .post('/api/v1/auth/logout')
      .set('Authorization', 'Bearer seller-token');
    assert.equal(logoutRes.status, 200);

    await dbLogTransport.flush();

    const auditActions = store.auditLogs.map((a) => a.action);
    assert.ok(auditActions.includes('LOGIN_FAILED'));
    assert.ok(auditActions.includes('LOGIN_SUCCESS'));
    assert.ok(auditActions.includes('TOKEN_REFRESH'));
    assert.ok(auditActions.includes('INVALID_REFRESH_TOKEN'));
    assert.ok(auditActions.includes('LOGOUT'));

    const secTypes = store.securityEvents.map((e) => e.event_type);
    assert.ok(secTypes.includes('LOGIN_FAILED'));
    assert.ok(secTypes.includes('INVALID_REFRESH_TOKEN'));
  });

  it('records audit logs for product, inventory, and sales business operations', async () => {
    const productRes = await request(app)
      .post('/api/v1/seller/products')
      .set('Authorization', 'Bearer seller-token')
      .send({ store_id: storeId, name: 'Kundan Gold Bangle' });
    assert.equal(productRes.status, 201);

    const stockRes = await request(app)
      .post('/api/v1/seller/inventory/adjustments')
      .set('Authorization', 'Bearer seller-token')
      .send({
        store_id: storeId,
        variant_id: variantId,
        operation: 'add',
        quantity: 20,
        reason: 'Opening stock',
      });
    assert.equal(stockRes.status, 200);

    const saleRes = await request(app)
      .post('/api/v1/seller/sales')
      .set('Authorization', 'Bearer seller-token')
      .send({
        store_id: storeId,
        variant_id: variantId,
        quantity: 2,
        unit_selling_price: 1500,
        payment_method: 'upi',
      });
    assert.equal(saleRes.status, 201);

    await dbLogTransport.flush();

    const actions = store.auditLogs.map((a) => a.action);
    assert.ok(actions.includes('PRODUCT_CREATED'));
    assert.ok(actions.includes('STOCK_ADDED'));
    assert.ok(actions.includes('SALE_CREATED'));

    const saleAudit = store.auditLogs.find((a) => a.action === 'SALE_CREATED');
    assert.equal(saleAudit?.actor_id, sellerId);
    assert.equal(saleAudit?.actor_role, 'seller');
    assert.ok(saleAudit?.request_id);
  });

  it('protects admin log endpoints from customers/sellers and supports filtered queries for admins', async () => {
    const customerAttempt = await request(app)
      .get('/api/v1/admin/logs')
      .set('Authorization', 'Bearer customer-token');
    assert.equal(customerAttempt.status, 403);

    const anonAttempt = await request(app).get('/api/v1/admin/logs');
    assert.equal(anonAttempt.status, 401);

    await dbLogTransport.flush();

    const adminLogsRes = await request(app)
      .get('/api/v1/admin/logs?level=WARN&page=1&pageSize=10')
      .set('Authorization', 'Bearer admin-token');
    assert.equal(adminLogsRes.status, 200);
    assert.equal(adminLogsRes.body.success, true);
    assert.equal(adminLogsRes.body.meta.page, 1);

    const secRes = await request(app)
      .get('/api/v1/admin/logs/security?eventType=PERMISSION_DENIED')
      .set('Authorization', 'Bearer admin-token');
    assert.equal(secRes.status, 200);
    assert.ok(
      secRes.body.data.some((e: SecurityEventRecord) => e.event_type === 'PERMISSION_DENIED'),
    );

    const badRange = await request(app)
      .get('/api/v1/admin/logs?from=2026-01-01T00:00:00.000Z&to=2026-06-01T00:00:00.000Z')
      .set('Authorization', 'Bearer admin-token');
    assert.equal(badRange.status, 400);
  });

  it('rejects malicious X-Request-Id headers and records aborted requests accurately', async () => {
    const injectedRes = await request(app)
      .get('/api/v1/health')
      .set('X-Request-Id', 'bad id with spaces & symbols!');
    assert.equal(injectedRes.status, 200);
    assert.notEqual(injectedRes.headers['x-request-id'], 'bad id with spaces & symbols!');

    // Exercise aborted connection handling via a slow route closed early
    const abortApp = createApp({
      enableRateLimit: false,
      configureRoutes: (expressApp) => {
        expressApp.get('/test/slow-abort', (_req, res) => {
          setTimeout(() => {
            if (!res.writableEnded) {
              res.end('too late');
            }
          }, 150);
        });
      },
    });

    const http = await import('node:http');
    const server = abortApp.listen(0);
    const addr = server.address() as { port: number };

    await new Promise<void>((resolve) => {
      const req = http.get(`http://127.0.0.1:${addr.port}/test/slow-abort`);
      req.on('error', () => resolve());
      setTimeout(() => {
        req.destroy();
        setTimeout(resolve, 50);
      }, 20);
    });

    await new Promise<void>((resolve) => server.close(() => resolve()));
    await dbLogTransport.flush();

    const abortedLog = store.appLogs.find(
      (l) => l.endpoint === '/test/slow-abort' && l.outcome === 'aborted',
    );
    assert.ok(abortedLog);
    assert.equal(abortedLog.level, 'WARN');
    assert.ok((abortedLog.duration_ms ?? 0) > 0);
  });

  it('resolves Express trust proxy config securely and validates env presets', () => {
    assert.deepEqual(resolveExpressTrustProxy('loopback, linklocal, uniquelocal'), [
      'loopback',
      'linklocal',
      'uniquelocal',
    ]);
    assert.equal(resolveExpressTrustProxy('false'), false);
    assert.equal(resolveExpressTrustProxy('1'), 1);

    const devCfg = loadEnvConfig({ NODE_ENV: 'development' });
    assert.equal(devCfg.resolvedLogPretty, true);
    assert.equal(devCfg.resolvedLogLevel, 'debug');
    assert.equal(devCfg.resolvedLogDbEnabled, true);

    const testCfg = loadEnvConfig({ NODE_ENV: 'test' });
    assert.equal(testCfg.resolvedLogPretty, false);
    assert.equal(testCfg.resolvedLogLevel, 'warn');
  });
});
