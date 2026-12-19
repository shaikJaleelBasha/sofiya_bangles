import { env } from '../../config/env.js';
import { getTelemetryInstruments } from '../../telemetry/otel.js';
import { logger } from '../core/logger.js';
import { getLogPersistenceAdapter, type LogPersistenceAdapter } from '../repositories/logRepository.js';
import type {
  ApplicationLogRecord,
  AuditLogRecord,
  SecurityEventRecord,
} from '../types/logging.types.js';

export type QueueEntry =
  | { table: 'application_logs'; record: ApplicationLogRecord }
  | { table: 'audit_logs'; record: AuditLogRecord }
  | { table: 'security_events'; record: SecurityEventRecord };

export interface QueueTransportOptions {
  enabled?: boolean;
  batchSize?: number;
  flushIntervalMs?: number;
  maxQueueSize?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  adapter?: LogPersistenceAdapter;
}

export interface QueueMetricsSnapshot {
  pendingCount: number;
  droppedCount: number;
  persistedCount: number;
  failedBatchCount: number;
  isFlushing: boolean;
  isShuttingDown: boolean;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Bounded asynchronous batch queue for PostgreSQL/Supabase log persistence.
 * Never blocks HTTP request handlers and keeps the API operational if the DB is unavailable.
 */
export class DatabaseQueueTransport {
  private readonly queue: QueueEntry[] = [];
  private readonly enabled: boolean;
  private readonly batchSize: number;
  private readonly flushIntervalMs: number;
  private readonly maxQueueSize: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly adapterProvider: () => LogPersistenceAdapter;

  private timer: NodeJS.Timeout | null = null;
  private activeFlushPromise: Promise<void> | null = null;
  private isShuttingDown = false;
  private droppedCount = 0;
  private persistedCount = 0;
  private failedBatchCount = 0;
  private lastOverflowWarnAt = 0;

  constructor(options: QueueTransportOptions = {}) {
    this.enabled = options.enabled ?? env.resolvedLogDbEnabled;
    this.batchSize = options.batchSize ?? env.LOG_DB_BATCH_SIZE;
    this.flushIntervalMs = options.flushIntervalMs ?? env.LOG_DB_FLUSH_INTERVAL_MS;
    this.maxQueueSize = options.maxQueueSize ?? env.LOG_DB_MAX_QUEUE_SIZE;
    this.maxRetries = options.maxRetries ?? env.LOG_DB_MAX_RETRIES;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? env.LOG_DB_RETRY_BASE_DELAY_MS;
    this.adapterProvider = options.adapter
      ? () => options.adapter!
      : () => getLogPersistenceAdapter();

    if (this.enabled) {
      this.startTimer();
    }
  }

  private startTimer(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.flush();
    }, this.flushIntervalMs);
    this.timer.unref();
  }

  private stopTimer(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public enqueue(entry: QueueEntry): boolean {
    if (!this.enabled || this.isShuttingDown) {
      return false;
    }

    if (this.queue.length >= this.maxQueueSize) {
      this.queue.shift();
      this.droppedCount += 1;
      const now = Date.now();
      if (now - this.lastOverflowWarnAt >= 10000) {
        this.lastOverflowWarnAt = now;
        logger.warn(
          {
            moduleContext: 'DatabaseQueueTransport',
            maxQueueSize: this.maxQueueSize,
            droppedCount: this.droppedCount,
          },
          'Log persistence queue overflow: oldest log entry dropped',
        );
      }
    }

    this.queue.push(entry);

    if (this.queue.length >= this.batchSize) {
      void this.flush();
    }

    return true;
  }

  private async persistWithRetry(batch: QueueEntry[]): Promise<void> {
    const adapter = this.adapterProvider();

    const appLogs: ApplicationLogRecord[] = [];
    const auditLogs: AuditLogRecord[] = [];
    const secEvents: SecurityEventRecord[] = [];

    for (const item of batch) {
      if (item.table === 'application_logs') appLogs.push(item.record);
      else if (item.table === 'audit_logs') auditLogs.push(item.record);
      else if (item.table === 'security_events') secEvents.push(item.record);
    }

    let attempt = 0;
    while (true) {
      try {
        await Promise.all([
          appLogs.length > 0 ? adapter.insertApplicationLogs(appLogs) : Promise.resolve(),
          auditLogs.length > 0 ? adapter.insertAuditLogs(auditLogs) : Promise.resolve(),
          secEvents.length > 0 ? adapter.insertSecurityEvents(secEvents) : Promise.resolve(),
        ]);
        this.persistedCount += batch.length;
        return;
      } catch (err) {
        if (attempt >= this.maxRetries) {
          this.failedBatchCount += 1;
          getTelemetryInstruments().dbLogFailureCounter.add(1);
          logger.error(
            {
              moduleContext: 'DatabaseQueueTransport',
              batchSize: batch.length,
              attempts: attempt + 1,
              err,
            },
            'Database log batch persistence failed after retries; dropping batch to protect API availability',
          );
          return;
        }
        const delayMs = this.retryBaseDelayMs * 2 ** attempt;
        attempt += 1;
        await sleep(delayMs);
      }
    }
  }

  public async flush(): Promise<void> {
    if (!this.enabled) return;

    if (this.activeFlushPromise) {
      await this.activeFlushPromise;
      if (this.queue.length === 0) return;
    }

    this.activeFlushPromise = (async () => {
      while (this.queue.length > 0) {
        const batch = this.queue.splice(0, this.batchSize);
        await this.persistWithRetry(batch);
      }
    })();

    try {
      await this.activeFlushPromise;
    } finally {
      this.activeFlushPromise = null;
    }
  }

  public async shutdown(): Promise<void> {
    this.isShuttingDown = true;
    this.stopTimer();
    if (this.activeFlushPromise) {
      await this.activeFlushPromise;
    }
    while (this.queue.length > 0) {
      const batch = this.queue.splice(0, this.batchSize);
      await this.persistWithRetry(batch);
    }
  }

  public getMetrics(): QueueMetricsSnapshot {
    return {
      pendingCount: this.queue.length,
      droppedCount: this.droppedCount,
      persistedCount: this.persistedCount,
      failedBatchCount: this.failedBatchCount,
      isFlushing: this.activeFlushPromise !== null,
      isShuttingDown: this.isShuttingDown,
    };
  }
}

export const dbLogTransport = new DatabaseQueueTransport();
