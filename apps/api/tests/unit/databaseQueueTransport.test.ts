import '../setupTestEnv.js';
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import type { LogPersistenceAdapter } from '../../src/logging/repositories/logRepository.js';
import { DatabaseQueueTransport } from '../../src/logging/transports/databaseQueueTransport.js';
import type { ApplicationLogRecord } from '../../src/logging/types/logging.types.js';

function makeRecord(index: number): ApplicationLogRecord {
  return {
    created_at: new Date().toISOString(),
    level: 'INFO',
    message: `log-${index}`,
    request_id: `req-${index}`,
    trace_id: null,
    span_id: null,
    environment: 'test',
    service_name: 'sofiya-bangles-api',
    app_version: '1.0.0',
    http_method: 'GET',
    endpoint: '/api/v1/health',
    status_code: 200,
    status_message: 'OK',
    duration_ms: 1.5,
    response_size_bytes: 64,
    outcome: 'success',
    ip_address: '127.0.0.1',
    ip_version: 'IPv4',
    user_agent: 'node-test',
    browser: 'unknown',
    os: 'unknown',
    device_type: 'cli/bot',
    user_id: null,
    user_role: null,
    module_context: 'Test',
    error_name: null,
    error_message: null,
    error_stack: null,
    metadata: {},
  };
}

function createMockAdapter(
  overrides: Partial<LogPersistenceAdapter> = {},
): LogPersistenceAdapter {
  return {
    insertApplicationLogs: mock.fn(async () => undefined),
    insertAuditLogs: mock.fn(async () => undefined),
    insertSecurityEvents: mock.fn(async () => undefined),
    queryApplicationLogs: mock.fn(async () => ({ items: [], page: 1, pageSize: 25, total: 0 })),
    queryErrorLogs: mock.fn(async () => ({ items: [], page: 1, pageSize: 25, total: 0 })),
    queryAuditLogs: mock.fn(async () => ({ items: [], page: 1, pageSize: 25, total: 0 })),
    querySecurityEvents: mock.fn(async () => ({ items: [], page: 1, pageSize: 25, total: 0 })),
    ...overrides,
  };
}

describe('DatabaseQueueTransport (Batching, Retry, Overflow, DB Outage)', () => {
  it('batches logs and flushes automatically on shutdown', async () => {
    const batches: ApplicationLogRecord[][] = [];
    const adapter = createMockAdapter({
      insertApplicationLogs: async (records) => {
        batches.push(records);
      },
    });

    const transport = new DatabaseQueueTransport({
      enabled: true,
      batchSize: 3,
      flushIntervalMs: 60_000,
      maxQueueSize: 20,
      maxRetries: 1,
      retryBaseDelayMs: 5,
      adapter,
    });

    transport.enqueue({ table: 'application_logs', record: makeRecord(1) });
    transport.enqueue({ table: 'application_logs', record: makeRecord(2) });
    transport.enqueue({ table: 'application_logs', record: makeRecord(3) });
    transport.enqueue({ table: 'application_logs', record: makeRecord(4) });

    await transport.shutdown();

    assert.equal(batches.length, 2);
    assert.equal(batches[0].length, 3);
    assert.equal(batches[1].length, 1);
    assert.equal(transport.getMetrics().persistedCount, 4);
    assert.equal(transport.getMetrics().pendingCount, 0);
  });

  it('retries failed batch writes with backoff and succeeds when DB recovers', async () => {
    let attempts = 0;
    const adapter = createMockAdapter({
      insertApplicationLogs: async () => {
        attempts += 1;
        if (attempts < 3) {
          throw new Error('ECONNREFUSED');
        }
      },
    });

    const transport = new DatabaseQueueTransport({
      enabled: true,
      batchSize: 5,
      flushIntervalMs: 60_000,
      maxQueueSize: 20,
      maxRetries: 3,
      retryBaseDelayMs: 5,
      adapter,
    });

    transport.enqueue({ table: 'application_logs', record: makeRecord(1) });
    await transport.shutdown();

    assert.equal(attempts, 3);
    assert.equal(transport.getMetrics().persistedCount, 1);
    assert.equal(transport.getMetrics().failedBatchCount, 0);
  });

  it('survives complete DB outage without throwing and bounds queue on overflow', async () => {
    const adapter = createMockAdapter({
      insertApplicationLogs: async () => {
        throw new Error('DB DOWN');
      },
    });

    const transport = new DatabaseQueueTransport({
      enabled: true,
      batchSize: 10,
      flushIntervalMs: 60_000,
      maxQueueSize: 3,
      maxRetries: 1,
      retryBaseDelayMs: 5,
      adapter,
    });

    for (let i = 1; i <= 5; i += 1) {
      transport.enqueue({ table: 'application_logs', record: makeRecord(i) });
    }

    assert.equal(transport.getMetrics().droppedCount, 2);
    assert.equal(transport.getMetrics().pendingCount, 3);

    await transport.shutdown();
    assert.equal(transport.getMetrics().failedBatchCount, 1);
    assert.equal(transport.getMetrics().pendingCount, 0);
  });
});
