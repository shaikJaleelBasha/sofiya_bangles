import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../../config/env.js';
import { getActiveTraceIds } from '../../telemetry/otel.js';
import { runWithRequestContext } from '../core/asyncContext.js';
import { loggingService } from '../services/loggingService.js';
import type { ClientNetworkInfo, RequestContext } from '../types/logging.types.js';
import { extractClientNetworkInfo } from '../utils/ipExtractor.js';
import { detectLogInjection } from '../utils/sanitizer.js';
import { parseUserAgent } from '../utils/userAgentParser.js';

const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9._-]{8,64}$/;

declare global {
  namespace Express {
    interface Request {
      requestContext?: RequestContext;
      networkInfo?: ClientNetworkInfo;
    }
  }
}

function resolveRequestId(req: Request): string {
  const incoming = req.headers['x-request-id'];
  if (typeof incoming === 'string' && SAFE_REQUEST_ID_REGEX.test(incoming.trim())) {
    return incoming.trim();
  }
  return crypto.randomUUID();
}

/**
 * Establishes AsyncLocalStorage context, requestId, traceId, client IP, and parsed UA
 * for every incoming HTTP request.
 */
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = resolveRequestId(req);
  const networkInfo = extractClientNetworkInfo(req, env.resolvedTrustedProxies);
  const device = parseUserAgent(req.headers['user-agent']);
  const activeTrace = getActiveTraceIds();

  const endpoint = req.originalUrl || req.url || '/';
  const context: RequestContext = {
    requestId,
    traceId: activeTrace.traceId,
    spanId: activeTrace.spanId,
    ip: networkInfo.ip,
    ipVersion: networkInfo.ipVersion,
    method: req.method,
    endpoint,
    startTimeNs: process.hrtime.bigint(),
    device,
  };

  req.requestContext = context;
  req.networkInfo = networkInfo;
  res.setHeader('X-Request-Id', requestId);
  if (activeTrace.traceId) {
    res.setHeader('X-Trace-Id', activeTrace.traceId);
  }

  runWithRequestContext(context, () => {
    if (networkInfo.untrustedForwardedHeader) {
      void loggingService.recordSecurityEvent({
        eventType: 'UNTRUSTED_PROXY_HEADER',
        severity: 'LOW',
        description: 'Ignored X-Forwarded-For/X-Real-IP from untrusted socket peer',
        ipAddress: networkInfo.ip,
        ipVersion: networkInfo.ipVersion,
        endpoint,
        httpMethod: req.method,
        userAgent: device.raw,
        metadata: {
          socketRemoteAddress: networkInfo.socketRemoteAddress,
          forwardedChain: networkInfo.forwardedChain,
        },
      });
    }

    const rawUa = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
    if (detectLogInjection(endpoint) || detectLogInjection(rawUa)) {
      void loggingService.recordSecurityEvent({
        eventType: 'LOG_INJECTION_ATTEMPT',
        severity: 'MEDIUM',
        description: 'Control characters or CRLF detected in incoming request metadata',
        ipAddress: networkInfo.ip,
        ipVersion: networkInfo.ipVersion,
        endpoint,
        httpMethod: req.method,
        userAgent: device.raw,
      });
    }

    next();
  });
}
