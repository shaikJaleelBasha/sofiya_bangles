import type { NextFunction, Request, Response } from 'express';
import { pinoHttp } from 'pino-http';
import { env } from '../../config/env.js';
import { getActiveTraceIds, getTelemetryInstruments } from '../../telemetry/otel.js';
import { getRequestContext } from '../core/asyncContext.js';
import { logger } from '../core/logger.js';
import { loggingService } from '../services/loggingService.js';
import type { ApplicationLogRecord, LogLevel, LogOutcome } from '../types/logging.types.js';
import { sanitizeError, sanitizeHeaders, sanitizeString } from '../utils/sanitizer.js';

const pinoHttpMiddleware = pinoHttp({
  logger,
  autoLogging: false,
  genReqId: (req) => {
    const expressReq = req as Request;
    return expressReq.requestContext?.requestId ?? getRequestContext()?.requestId ?? 'unknown';
  },
  serializers: {
    req: (req) => ({
      id: req.id,
      method: req.method,
      url: sanitizeString(req.url ?? '', 500),
      headers: sanitizeHeaders(req.headers),
    }),
    res: (res) => ({
      statusCode: res.statusCode,
    }),
  },
});

function resolveOutcome(statusCode: number, aborted: boolean): LogOutcome {
  if (aborted) return 'aborted';
  if (statusCode >= 500) return 'server_error';
  if (statusCode >= 400) return 'client_error';
  return 'success';
}

function resolveLogLevel(statusCode: number, aborted: boolean): LogLevel {
  if (statusCode >= 500) return 'ERROR';
  if (statusCode >= 400 || aborted) return 'WARN';
  return 'INFO';
}

/**
 * Integrates pino-http request attachment with high-resolution timing (`hrtime.bigint`),
 * `finish` / `close` aborted-connection handling, OpenTelemetry metrics, and async DB persistence.
 */
export function httpLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  pinoHttpMiddleware(req, res, () => {
    const startNs = req.requestContext?.startTimeNs ?? process.hrtime.bigint();
    let logged = false;
    let trackedResponseBytes = 0;

    const originalWrite = res.write.bind(res);
    const originalEnd = res.end.bind(res);

    res.write = ((chunk: unknown, ...args: unknown[]) => {
      if (chunk !== undefined && chunk !== null) {
        trackedResponseBytes += Buffer.isBuffer(chunk)
          ? chunk.length
          : Buffer.byteLength(String(chunk));
      }
      return (originalWrite as (...a: unknown[]) => boolean)(chunk, ...args);
    }) as typeof res.write;

    res.end = ((chunk?: unknown, ...args: unknown[]) => {
      if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
        trackedResponseBytes += Buffer.isBuffer(chunk)
          ? chunk.length
          : Buffer.byteLength(String(chunk));
      }
      return (originalEnd as (...a: unknown[]) => Response)(chunk, ...args);
    }) as typeof res.end;

    const finalizeRequestLog = (aborted: boolean) => {
      if (logged) return;
      logged = true;

      const durationNs = process.hrtime.bigint() - startNs;
      const durationMs = Number((Number(durationNs) / 1_000_000).toFixed(3));
      const ctx = req.requestContext ?? getRequestContext();
      const activeTrace = getActiveTraceIds();
      const statusCode = res.statusCode;
      const statusMessage = sanitizeString(res.statusMessage || '', 120) || null;
      const outcome = resolveOutcome(statusCode, aborted);
      const level = resolveLogLevel(statusCode, aborted);
      const endpoint = sanitizeString(req.originalUrl || req.url || '/', 500);

      const contentLengthHeader = res.getHeader('content-length');
      const parsedHeaderSize =
        contentLengthHeader !== undefined ? Number(contentLengthHeader) : Number.NaN;
      const responseSizeBytes = Number.isFinite(parsedHeaderSize)
        ? parsedHeaderSize
        : trackedResponseBytes;

      const instruments = getTelemetryInstruments();
      instruments.requestDurationHistogram.record(durationMs, {
        'http.request.method': req.method,
        'http.route': req.route?.path ? String(req.route.path) : endpoint,
        'http.response.status_code': statusCode,
        'http.outcome': outcome,
      });

      if (statusCode >= 400 || aborted) {
        instruments.requestErrorCounter.add(1, {
          'http.request.method': req.method,
          'http.response.status_code': statusCode,
          'http.outcome': outcome,
        });
      }

      const errInfo = res.err ? sanitizeError(res.err, env.NODE_ENV !== 'production' || statusCode >= 500) : null;

      const record: ApplicationLogRecord = {
        created_at: new Date().toISOString(),
        level,
        message: aborted
          ? `HTTP ${req.method} ${endpoint} aborted by client`
          : `HTTP ${req.method} ${endpoint} completed with ${statusCode}`,
        request_id: ctx?.requestId ?? null,
        trace_id: ctx?.traceId ?? activeTrace.traceId ?? null,
        span_id: ctx?.spanId ?? activeTrace.spanId ?? null,
        environment: env.NODE_ENV,
        service_name: env.SERVICE_NAME,
        app_version: env.APP_VERSION,
        http_method: req.method,
        endpoint,
        status_code: statusCode,
        status_message: statusMessage,
        duration_ms: durationMs,
        response_size_bytes: responseSizeBytes,
        outcome,
        ip_address: ctx?.ip ?? null,
        ip_version: ctx?.ipVersion ?? null,
        user_agent: ctx?.device?.raw ?? null,
        browser: ctx?.device?.browser ?? null,
        os: ctx?.device?.os ?? null,
        device_type: ctx?.device?.deviceType ?? null,
        user_id: ctx?.userId ?? null,
        user_role: ctx?.userRole ? String(ctx.userRole) : null,
        module_context: 'HttpAccessLogger',
        error_name: errInfo?.name ?? null,
        error_message: errInfo?.message ?? null,
        error_stack: errInfo?.stack ?? null,
        metadata: {
          trustedProxyUsed: req.networkInfo?.trustedProxyUsed ?? false,
          browserVersion: ctx?.device?.browserVersion ?? null,
          osVersion: ctx?.device?.osVersion ?? null,
        },
      };

      const pinoLevel = level.toLowerCase() as 'error' | 'warn' | 'info';
      req.log[pinoLevel](
        {
          requestId: record.request_id,
          traceId: record.trace_id,
          method: record.http_method,
          endpoint: record.endpoint,
          statusCode: record.status_code,
          statusMessage: record.status_message,
          durationMs: record.duration_ms,
          responseSizeBytes: record.response_size_bytes,
          outcome: record.outcome,
          ip: record.ip_address,
          ipVersion: record.ip_version,
          browser: record.browser,
          os: record.os,
          deviceType: record.device_type,
          userId: record.user_id,
          userRole: record.user_role,
          ...(errInfo ? { error: errInfo } : {}),
        },
        record.message,
      );

      loggingService.enqueueHttpRequestLog(record);
    };

    res.once('finish', () => finalizeRequestLog(false));
    res.once('close', () => {
      if (!res.writableEnded) {
        finalizeRequestLog(true);
      }
    });

    next();
  });
}
