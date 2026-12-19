import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../../config/env.js';
import { getActiveTraceIds } from '../../telemetry/otel.js';
import { getRequestContext } from '../core/asyncContext.js';
import { AppError } from '../errors/appErrors.js';
import { loggingService } from '../services/loggingService.js';
import { sanitizeError, sanitizeMetadata, sanitizeString } from '../utils/sanitizer.js';

function mapErrorResponse(err: unknown): {
  statusCode: number;
  code: string;
  message: string;
  details?: Record<string, unknown>;
  moduleContext: string;
  isOperational: boolean;
} {
  if (err instanceof ZodError) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: {
        issues: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: sanitizeString(issue.message, 300),
          code: issue.code,
        })),
      },
      moduleContext: 'ZodValidator',
      isOperational: true,
    };
  }

  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      code: err.code,
      message: sanitizeString(err.message, 500),
      details: err.details ? sanitizeMetadata(err.details) : undefined,
      moduleContext: err.moduleContext,
      isOperational: err.isOperational,
    };
  }

  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    return {
      statusCode: 400,
      code: 'INVALID_JSON',
      message: 'Malformed JSON payload',
      moduleContext: 'BodyParser',
      isOperational: true,
    };
  }

  return {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected internal error occurred',
    moduleContext: 'UnhandledRouteError',
    isOperational: false,
  };
}

export function notFoundHandler(req: Request, res: Response): void {
  const endpoint = sanitizeString(req.originalUrl || req.url || '/', 500);
  res.status(404).json({
    success: false,
    data: null,
    error: {
      code: 'NOT_FOUND',
      message: `Route ${req.method} ${endpoint} not found`,
    },
  });
}

/**
 * Centralized Express error handler.
 * Captures sanitized error metadata + trace/request correlation and returns the standardized envelope.
 */
export function errorHandlerMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const mapped = mapErrorResponse(err);
  const ctx = req.requestContext ?? getRequestContext();
  const activeTrace = getActiveTraceIds();
  const sanitizedErr = sanitizeError(err, true);
  const endpoint = sanitizeString(req.originalUrl || req.url || '/', 500);

  if (err instanceof Error) {
    res.err = err;
  } else {
    res.err = new Error(sanitizedErr.message);
  }

  const logPayload = {
    moduleContext: mapped.moduleContext,
    httpMethod: req.method,
    endpoint,
    statusCode: mapped.statusCode,
    error: err,
    outcome: mapped.statusCode >= 500 ? ('server_error' as const) : ('client_error' as const),
    metadata: {
      errorCode: mapped.code,
      isOperational: mapped.isOperational,
      requestId: ctx?.requestId ?? null,
      traceId: ctx?.traceId ?? activeTrace.traceId ?? null,
      details: mapped.details,
    },
    message: `${mapped.code}: ${sanitizedErr.message}`,
  };

  if (mapped.statusCode >= 500) {
    loggingService.error(logPayload);
  } else {
    loggingService.warn(logPayload);
  }

  const responseError: Record<string, unknown> = {
    code: mapped.code,
    message: mapped.message,
  };

  if (mapped.details && (mapped.statusCode < 500 || env.NODE_ENV !== 'production')) {
    responseError.details = mapped.details;
  }

  if (ctx?.requestId) {
    responseError.requestId = ctx.requestId;
  }

  res.status(mapped.statusCode).json({
    success: false,
    data: null,
    error: responseError,
  });
}
