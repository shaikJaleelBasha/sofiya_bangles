import os from 'node:os';
import { trace } from '@opentelemetry/api';
import pino, { type DestinationStream, type Logger, type LoggerOptions } from 'pino';
import { env, type AppConfig } from '../../config/env.js';
import { getRequestContext } from './asyncContext.js';
import { sanitizeValue } from '../utils/sanitizer.js';

export interface CreateLoggerOptions {
  config?: AppConfig;
  destination?: DestinationStream;
}

const HOSTNAME = os.hostname();

/**
 * Builds the centralized Pino logger instance configured for development, test, or production.
 */
export function createAppLogger(options: CreateLoggerOptions = {}): Logger {
  const cfg = options.config ?? env;
  const usePretty = cfg.resolvedLogPretty && !options.destination;

  const baseOptions: LoggerOptions = {
    level: cfg.resolvedLogLevel,
    timestamp: pino.stdTimeFunctions.isoTime,
    base: {
      service: cfg.SERVICE_NAME,
      version: cfg.APP_VERSION,
      environment: cfg.NODE_ENV,
      pid: process.pid,
      hostname: HOSTNAME,
    },
    redact: {
      paths: [
        'password',
        '*.password',
        'passwordHash',
        '*.passwordHash',
        'password_hash',
        '*.password_hash',
        'currentPassword',
        '*.currentPassword',
        'newPassword',
        '*.newPassword',
        'token',
        '*.token',
        'tokenHash',
        '*.tokenHash',
        'token_hash',
        '*.token_hash',
        'accessToken',
        '*.accessToken',
        'access_token',
        '*.access_token',
        'refreshToken',
        '*.refreshToken',
        'refresh_token',
        '*.refresh_token',
        'resetToken',
        '*.resetToken',
        'inviteToken',
        '*.inviteToken',
        'csrfToken',
        '*.csrfToken',
        'authorization',
        '*.authorization',
        'headers.authorization',
        'headers.cookie',
        'headers["x-csrf-token"]',
        'headers["x-bootstrap-secret"]',
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["x-csrf-token"]',
        'req.headers["x-bootstrap-secret"]',
        'res.headers["set-cookie"]',
        'apiKey',
        '*.apiKey',
        'privateKey',
        '*.privateKey',
        'connectionString',
        '*.connectionString',
      ],
      censor: '[REDACTED]',
    },
    mixin() {
      const ctx = getRequestContext();
      const activeSpan = trace.getActiveSpan()?.spanContext();

      const enriched: Record<string, unknown> = {};
      if (ctx?.requestId) enriched.requestId = ctx.requestId;
      if (ctx?.traceId || activeSpan?.traceId) {
        enriched.traceId = ctx?.traceId ?? activeSpan?.traceId;
      }
      if (ctx?.spanId || activeSpan?.spanId) {
        enriched.spanId = ctx?.spanId ?? activeSpan?.spanId;
      }
      if (ctx?.userId) enriched.userId = ctx.userId;
      if (ctx?.userRole) enriched.userRole = ctx.userRole;
      if (ctx?.ip) enriched.ip = ctx.ip;
      if (ctx?.endpoint) enriched.endpoint = ctx.endpoint;
      return enriched;
    },
    hooks: {
      logMethod(inputArgs, method) {
        if (inputArgs.length === 0) {
          return method.apply(this, inputArgs);
        }
        const sanitizedArgs = inputArgs.map((arg) => sanitizeValue(arg)) as Parameters<typeof method>;
        return method.apply(this, sanitizedArgs);
      },
    },
  };

  if (usePretty) {
    const prettyTransport = pino.transport({
      target: 'pino-pretty',
      options: {
        colorize: true,
        translateTime: 'SYS:yyyy-mm-dd HH:MM:ss.l',
        ignore: 'pid,hostname,service,version,environment',
        levelFirst: true,
        singleLine: false,
        errorLikeObjectKeys: ['err', 'error'],
        messageFormat:
          '{if requestId}[req:{requestId}] {end}{if ip}[{ip}] {end}{if method}{method} {end}{if endpoint}{endpoint} {end}{if statusCode}-> {statusCode} {end}{if durationMs}({durationMs}ms) {end}{msg}',
      },
    });
    return pino(baseOptions, prettyTransport);
  }

  // Standardize level label to uppercase JSON in production/test
  baseOptions.formatters = {
    level(label) {
      return { level: label.toUpperCase() };
    },
  };

  const dest = options.destination ?? pino.destination({ fd: 1, sync: false });
  return pino(baseOptions, dest);
}

export const logger: Logger = createAppLogger();
