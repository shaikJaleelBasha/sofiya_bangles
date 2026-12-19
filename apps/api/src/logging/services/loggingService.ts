import { env } from '../../config/env.js';
import { getActiveTraceIds } from '../../telemetry/otel.js';
import { getRequestContext } from '../core/asyncContext.js';
import { logger } from '../core/logger.js';
import { getLogPersistenceAdapter } from '../repositories/logRepository.js';
import { dbLogTransport, type DatabaseQueueTransport } from '../transports/databaseQueueTransport.js';
import type {
  ApplicationLogRecord,
  AuditAction,
  AuditLogRecord,
  AuditQueryFilters,
  LogLevel,
  LogOutcome,
  LogQueryFilters,
  PaginatedResult,
  SecurityEventQueryFilters,
  SecurityEventRecord,
  SecurityEventType,
  SecuritySeverity,
} from '../types/logging.types.js';
import { sanitizeError, sanitizeMetadata, sanitizeString } from '../utils/sanitizer.js';

export interface LogEntryInput {
  message: string;
  moduleContext?: string;
  metadata?: Record<string, unknown>;
  error?: unknown;
  outcome?: LogOutcome;
  httpMethod?: string;
  endpoint?: string;
  statusCode?: number;
  statusMessage?: string;
  durationMs?: number;
  responseSizeBytes?: number;
}

export interface AuditEntryInput {
  action: AuditAction | string;
  entityType: string;
  entityId?: string | null;
  actorId?: string | null;
  actorRole?: string | null;
  status?: 'success' | 'failure';
  changeSet?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  /**
   * When true, writes synchronously/immediately to audit_logs so critical business
   * mutations are guaranteed not to be lost if the process exits right after commit.
   */
  critical?: boolean;
}

export interface SecurityEventInput {
  eventType: SecurityEventType | string;
  severity: SecuritySeverity;
  description: string;
  actorId?: string | null;
  actorRole?: string | null;
  ipAddress?: string | null;
  ipVersion?: 'IPv4' | 'IPv6' | 'unknown' | null;
  endpoint?: string | null;
  httpMethod?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
  immediate?: boolean;
}

function buildApplicationLogRecord(
  level: LogLevel,
  input: LogEntryInput,
): ApplicationLogRecord {
  const ctx = getRequestContext();
  const activeTrace = getActiveTraceIds();
  const errInfo = input.error ? sanitizeError(input.error, env.NODE_ENV !== 'production' || level === 'ERROR' || level === 'FATAL') : null;

  return {
    created_at: new Date().toISOString(),
    level,
    message: sanitizeString(input.message, 2000),
    request_id: ctx?.requestId ?? null,
    trace_id: ctx?.traceId ?? activeTrace.traceId ?? null,
    span_id: ctx?.spanId ?? activeTrace.spanId ?? null,
    environment: env.NODE_ENV,
    service_name: env.SERVICE_NAME,
    app_version: env.APP_VERSION,
    http_method: input.httpMethod ?? ctx?.method ?? null,
    endpoint: input.endpoint ?? ctx?.endpoint ?? null,
    status_code: input.statusCode ?? null,
    status_message: input.statusMessage ? sanitizeString(input.statusMessage, 120) : null,
    duration_ms: input.durationMs ?? null,
    response_size_bytes: input.responseSizeBytes ?? null,
    outcome: input.outcome ?? 'internal',
    ip_address: ctx?.ip ?? null,
    ip_version: ctx?.ipVersion ?? null,
    user_agent: ctx?.device?.raw ?? null,
    browser: ctx?.device?.browser ?? null,
    os: ctx?.device?.os ?? null,
    device_type: ctx?.device?.deviceType ?? null,
    user_id: ctx?.userId ?? null,
    user_role: ctx?.userRole ? String(ctx.userRole) : null,
    module_context: input.moduleContext ? sanitizeString(input.moduleContext, 120) : null,
    error_name: errInfo?.name ?? null,
    error_message: errInfo?.message ?? null,
    error_stack: errInfo?.stack ?? null,
    metadata: sanitizeMetadata(input.metadata),
  };
}

export class LoggingService {
  constructor(private readonly transport: DatabaseQueueTransport = dbLogTransport) {}

  private emit(level: LogLevel, input: LogEntryInput): void {
    const record = buildApplicationLogRecord(level, input);
    const pinoLevel = level.toLowerCase() as 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace';

    const logPayload: Record<string, unknown> = {
      moduleContext: record.module_context,
      ...(Object.keys(record.metadata).length > 0 ? { metadata: record.metadata } : {}),
      ...(record.error_name
        ? {
            error: {
              name: record.error_name,
              message: record.error_message,
              ...(record.error_stack ? { stack: record.error_stack } : {}),
            },
          }
        : {}),
    };

    logger[pinoLevel](logPayload, record.message);

    // Do not persist noisy trace/debug records in production even if invoked
    if (env.NODE_ENV === 'production' && (level === 'DEBUG' || level === 'TRACE')) {
      return;
    }

    this.transport.enqueue({ table: 'application_logs', record });
  }

  public fatal(input: LogEntryInput): void {
    this.emit('FATAL', input);
  }

  public error(input: LogEntryInput): void {
    this.emit('ERROR', input);
  }

  public warn(input: LogEntryInput): void {
    this.emit('WARN', input);
  }

  public info(input: LogEntryInput): void {
    this.emit('INFO', input);
  }

  public debug(input: LogEntryInput): void {
    this.emit('DEBUG', input);
  }

  public trace(input: LogEntryInput): void {
    this.emit('TRACE', input);
  }

  public enqueueHttpRequestLog(record: ApplicationLogRecord): void {
    this.transport.enqueue({ table: 'application_logs', record });
  }

  public async recordAudit(input: AuditEntryInput): Promise<AuditLogRecord> {
    const ctx = getRequestContext();
    const activeTrace = getActiveTraceIds();

    const record: AuditLogRecord = {
      created_at: new Date().toISOString(),
      actor_id: input.actorId ?? ctx?.userId ?? null,
      actor_role: input.actorRole ?? (ctx?.userRole ? String(ctx.userRole) : null),
      action: sanitizeString(input.action, 80),
      entity_type: sanitizeString(input.entityType, 80),
      entity_id: input.entityId ? sanitizeString(input.entityId, 120) : null,
      request_id: ctx?.requestId ?? null,
      trace_id: ctx?.traceId ?? activeTrace.traceId ?? null,
      ip_address: input.ipAddress ?? ctx?.ip ?? null,
      environment: env.NODE_ENV,
      service_name: env.SERVICE_NAME,
      status: input.status ?? 'success',
      change_set: sanitizeMetadata(input.changeSet),
      metadata: sanitizeMetadata(input.metadata),
    };

    logger.info(
      {
        moduleContext: 'AuditService',
        auditAction: record.action,
        entityType: record.entity_type,
        entityId: record.entity_id,
        actorId: record.actor_id,
        actorRole: record.actor_role,
        auditStatus: record.status,
      },
      `Audit: ${record.action} on ${record.entity_type}`,
    );

    if (input.critical && env.resolvedLogDbEnabled) {
      try {
        await getLogPersistenceAdapter().insertAuditLogs([record]);
        return record;
      } catch (err) {
        logger.error(
          { moduleContext: 'AuditService', auditAction: record.action, err },
          'Critical audit direct insert failed; falling back to bounded retry queue',
        );
      }
    }

    this.transport.enqueue({ table: 'audit_logs', record });
    return record;
  }

  public async recordSecurityEvent(input: SecurityEventInput): Promise<SecurityEventRecord> {
    const ctx = getRequestContext();
    const activeTrace = getActiveTraceIds();

    const record: SecurityEventRecord = {
      created_at: new Date().toISOString(),
      event_type: sanitizeString(input.eventType, 80),
      severity: input.severity,
      description: sanitizeString(input.description, 1000),
      actor_id: input.actorId ?? ctx?.userId ?? null,
      actor_role: input.actorRole ?? (ctx?.userRole ? String(ctx.userRole) : null),
      ip_address: input.ipAddress ?? ctx?.ip ?? null,
      ip_version: input.ipVersion ?? ctx?.ipVersion ?? null,
      endpoint: input.endpoint ?? ctx?.endpoint ?? null,
      http_method: input.httpMethod ?? ctx?.method ?? null,
      user_agent: input.userAgent ?? ctx?.device?.raw ?? null,
      request_id: ctx?.requestId ?? null,
      trace_id: ctx?.traceId ?? activeTrace.traceId ?? null,
      environment: env.NODE_ENV,
      metadata: sanitizeMetadata(input.metadata),
    };

    const logLevel = record.severity === 'HIGH' || record.severity === 'CRITICAL' ? 'error' : 'warn';
    logger[logLevel](
      {
        moduleContext: 'SecurityEventService',
        eventType: record.event_type,
        severity: record.severity,
        ip: record.ip_address,
        actorId: record.actor_id,
      },
      `Security event [${record.severity}] ${record.event_type}: ${record.description}`,
    );

    if (input.immediate && env.resolvedLogDbEnabled) {
      try {
        await getLogPersistenceAdapter().insertSecurityEvents([record]);
        return record;
      } catch (err) {
        logger.error(
          { moduleContext: 'SecurityEventService', eventType: record.event_type, err },
          'Immediate security event persistence failed; falling back to retry queue',
        );
      }
    }

    this.transport.enqueue({ table: 'security_events', record });
    return record;
  }
}

export class LogQueryService {
  private enforceDateWindow(from?: string, to?: string): { from?: string; to?: string } {
    const maxDays = env.LOG_QUERY_MAX_DAYS;
    const now = new Date();
    const effectiveTo = to ? new Date(to) : now;
    const effectiveFrom = from
      ? new Date(from)
      : new Date(effectiveTo.getTime() - maxDays * 24 * 60 * 60 * 1000);

    const diffDays = (effectiveTo.getTime() - effectiveFrom.getTime()) / (1000 * 60 * 60 * 24);
    if (diffDays < 0) {
      throw new Error('INVALID_DATE_RANGE: "from" must be earlier than or equal to "to"');
    }
    if (diffDays > maxDays) {
      throw new Error(`DATE_RANGE_EXCEEDED: Maximum query window is ${maxDays} days`);
    }

    return {
      from: effectiveFrom.toISOString(),
      to: effectiveTo.toISOString(),
    };
  }

  public async getApplicationLogs(filters: LogQueryFilters): Promise<PaginatedResult<ApplicationLogRecord>> {
    const range = this.enforceDateWindow(filters.from, filters.to);
    return getLogPersistenceAdapter().queryApplicationLogs({ ...filters, ...range });
  }

  public async getErrorLogs(filters: LogQueryFilters): Promise<PaginatedResult<ApplicationLogRecord>> {
    const range = this.enforceDateWindow(filters.from, filters.to);
    return getLogPersistenceAdapter().queryErrorLogs({ ...filters, ...range });
  }

  public async getAuditLogs(filters: AuditQueryFilters): Promise<PaginatedResult<AuditLogRecord>> {
    const range = this.enforceDateWindow(filters.from, filters.to);
    return getLogPersistenceAdapter().queryAuditLogs({ ...filters, ...range });
  }

  public async getSecurityEvents(
    filters: SecurityEventQueryFilters,
  ): Promise<PaginatedResult<SecurityEventRecord>> {
    const range = this.enforceDateWindow(filters.from, filters.to);
    return getLogPersistenceAdapter().querySecurityEvents({ ...filters, ...range });
  }
}

export const loggingService = new LoggingService();
export const logQueryService = new LogQueryService();
