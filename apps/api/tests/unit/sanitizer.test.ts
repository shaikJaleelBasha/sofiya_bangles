import '../setupTestEnv.js';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  detectLogInjection,
  sanitizeError,
  sanitizeHeaders,
  sanitizeMetadata,
  sanitizeString,
  sanitizeValue,
} from '../../src/logging/utils/sanitizer.js';

describe('Sanitizer & Log Injection Protection', () => {
  it('masks sensitive keys recursively including passwords, tokens, API keys, and DB URLs', () => {
    const input = {
      username: 'ayesha',
      password: 'super-secret-password',
      nested: {
        accessToken: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.sig',
        refresh_token: 'refresh-xyz',
        apiKey: 'sb_secret_123456',
        privateKey: '-----BEGIN PRIVATE KEY-----',
        connectionString: 'postgresql://postgres:secret@localhost:5432/postgres',
        payment: {
          cardNumber: '4111-1111-1111-1111',
          cvv: '999',
        },
        safeField: 'bangle-2.6',
      },
    };

    const sanitized = sanitizeMetadata(input) as Record<string, any>;
    assert.equal(sanitized.username, 'ayesha');
    assert.equal(sanitized.password, '[REDACTED]');
    assert.equal(sanitized.nested.accessToken, '[REDACTED]');
    assert.equal(sanitized.nested.refresh_token, '[REDACTED]');
    assert.equal(sanitized.nested.apiKey, '[REDACTED]');
    assert.equal(sanitized.nested.privateKey, '[REDACTED]');
    assert.equal(sanitized.nested.connectionString, '[REDACTED]');
    assert.equal(sanitized.nested.payment.cardNumber, '[REDACTED]');
    assert.equal(sanitized.nested.payment.cvv, '[REDACTED]');
    assert.equal(sanitized.nested.safeField, 'bangle-2.6');
  });

  it('sanitizes request headers and hides Authorization and Cookie values', () => {
    const headers = sanitizeHeaders({
      authorization: 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhIjoxfQ.sig',
      cookie: 'session=abc123; refresh=xyz',
      'x-api-key': 'secret-key',
      'user-agent': 'Mozilla/5.0',
    });

    assert.equal(headers.authorization, '[REDACTED]');
    assert.equal(headers.cookie, '[REDACTED]');
    assert.equal(headers['x-api-key'], '[REDACTED]');
    assert.equal(headers['user-agent'], 'Mozilla/5.0');
  });

  it('prevents log injection by stripping CR/LF, null bytes, and ANSI escape sequences', () => {
    const malicious = 'GET /products\r\n[INFO] Forged admin login\x1B[31mRED\x1B[0m\x00';
    assert.equal(detectLogInjection(malicious), true);

    const cleaned = sanitizeString(malicious);
    assert.equal(/[\r\n\x00\x1B]/.test(cleaned), false);
    assert.equal(cleaned, 'GET /products [INFO] Forged admin loginRED');
  });

  it('masks inline Bearer JWTs and PostgreSQL credentials inside error messages', () => {
    const err = new Error(
      'Connection failed for postgresql://admin:topsecret@db.internal:5432/prod with Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abc',
    );
    const sanitized = sanitizeError(err, true);
    assert.equal(sanitized.message.includes('topsecret'), false);
    assert.equal(sanitized.message.includes('eyJhbGciOiJIUzI1NiJ9'), false);
    assert.equal(sanitized.message.includes('postgresql://[REDACTED]@[REDACTED]'), true);
    assert.equal(sanitized.message.includes('Bearer [REDACTED]'), true);
  });

  it('handles circular object references without throwing', () => {
    const circular: Record<string, unknown> = { name: 'node' };
    circular.self = circular;

    const sanitized = sanitizeValue(circular) as Record<string, unknown>;
    assert.equal(sanitized.name, 'node');
    assert.equal(sanitized.self, '[CIRCULAR_REFERENCE]');
  });
});
