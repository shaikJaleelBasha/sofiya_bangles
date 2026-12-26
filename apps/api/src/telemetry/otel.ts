import { metrics, trace, type Counter, type Histogram } from '@opentelemetry/api';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { defaultResource, resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import {
  ATTR_SERVICE_NAME,
  ATTR_SERVICE_VERSION,
} from '@opentelemetry/semantic-conventions';
import { env } from '../config/env.js';

let sdkInstance: NodeSDK | null = null;
let initialized = false;

interface TelemetryInstruments {
  requestDurationHistogram: Histogram;
  requestErrorCounter: Counter;
  dbLogFailureCounter: Counter;
  authLoginTotal: Counter;
  authLoginFailureTotal: Counter;
  authSignupTotal: Counter;
  authTokenRefreshTotal: Counter;
  authTokenValidationFailureTotal: Counter;
  authAuthorizationFailureTotal: Counter;
  authRequestDuration: Histogram;
  authDbOperationDurationMs: Histogram;
}

let cachedInstruments: TelemetryInstruments | null = null;

export function getTelemetryInstruments(): TelemetryInstruments {
  if (cachedInstruments) {
    return cachedInstruments;
  }

  const meter = metrics.getMeter(env.SERVICE_NAME, env.APP_VERSION);

  cachedInstruments = {
    requestDurationHistogram: meter.createHistogram('http.server.request.duration_ms', {
      description: 'HTTP server request execution duration in milliseconds',
      unit: 'ms',
    }),
    requestErrorCounter: meter.createCounter('http.server.request.errors', {
      description: 'Total count of HTTP server 4xx/5xx and unhandled errors',
    }),
    dbLogFailureCounter: meter.createCounter('logging.db.persistence.failures', {
      description: 'Total count of failed database log batch persistence attempts',
    }),
    authLoginTotal: meter.createCounter('auth_login_total', {
      description: 'Total number of authentication login attempts',
    }),
    authLoginFailureTotal: meter.createCounter('auth_login_failure_total', {
      description: 'Total number of failed authentication login attempts',
    }),
    authSignupTotal: meter.createCounter('auth_signup_total', {
      description: 'Total number of user signup requests by role and outcome',
    }),
    authTokenRefreshTotal: meter.createCounter('auth_token_refresh_total', {
      description: 'Total number of opaque refresh token rotation attempts',
    }),
    authTokenValidationFailureTotal: meter.createCounter('auth_token_validation_failure_total', {
      description: 'Total number of opaque access token validation failures',
    }),
    authAuthorizationFailureTotal: meter.createCounter('auth_authorization_failure_total', {
      description: 'Total number of RBAC/permission/ownership authorization failures',
    }),
    authRequestDuration: meter.createHistogram('auth_request_duration', {
      description: 'Duration of authentication and authorization operations in milliseconds',
      unit: 'ms',
    }),
    authDbOperationDurationMs: meter.createHistogram('auth_db_operation_duration_ms', {
      description: 'Duration of authentication database operations in milliseconds',
      unit: 'ms',
    }),
  };

  return cachedInstruments;
}

export function getActiveTraceIds(): { traceId?: string; spanId?: string } {
  const spanContext = trace.getActiveSpan()?.spanContext();
  if (!spanContext) {
    return {};
  }
  return {
    traceId: spanContext.traceId,
    spanId: spanContext.spanId,
  };
}

/**
 * Initializes OpenTelemetry tracing and metrics BEFORE Express and DB modules are imported.
 * Safe to invoke multiple times (idempotent).
 */
export function initTelemetry(): NodeSDK | null {
  if (initialized) {
    return sdkInstance;
  }
  initialized = true;

  if (!env.OTEL_ENABLED || env.NODE_ENV === 'test') {
    return null;
  }

  const resource = defaultResource().merge(
    resourceFromAttributes({
      [ATTR_SERVICE_NAME]: env.SERVICE_NAME,
      [ATTR_SERVICE_VERSION]: env.APP_VERSION,
      'deployment.environment.name': env.NODE_ENV,
    }),
  );

  const instrumentations = [
    new HttpInstrumentation({
      ignoreIncomingRequestHook: (req) => req.url === '/api/v1/health' || req.url === '/health',
      // Never capture sensitive headers (Authorization, Cookie, CSRF, bootstrap secrets) in spans
      requestHook: (span) => {
        span.setAttribute('http.request.headers.redacted', true);
      },
      headersToSpanAttributes: {
        client: { requestHeaders: [], responseHeaders: [] },
        server: { requestHeaders: [], responseHeaders: [] },
      },
    }),
    new ExpressInstrumentation(),
    new PgInstrumentation({
      enhancedDatabaseReporting: false,
    }),
  ];

  const otlpEndpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim().replace(/\/+$/, '');
  const traceExporter = otlpEndpoint
    ? new OTLPTraceExporter({
        url: otlpEndpoint.endsWith('/v1/traces') ? otlpEndpoint : `${otlpEndpoint}/v1/traces`,
      })
    : undefined;

  sdkInstance = new NodeSDK({
    resource,
    instrumentations,
    ...(traceExporter ? { traceExporter } : {}),
  });

  sdkInstance.start();
  return sdkInstance;
}

export async function shutdownTelemetry(): Promise<void> {
  if (!sdkInstance) {
    return;
  }
  const sdk = sdkInstance;
  sdkInstance = null;
  await sdk.shutdown();
}

// Initialize immediately on module evaluation (imported first in server.ts)
initTelemetry();
