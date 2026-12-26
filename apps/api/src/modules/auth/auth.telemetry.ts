import { SpanStatusCode, trace, type Span } from '@opentelemetry/api';
import { env } from '../../config/env.js';
import { getTelemetryInstruments } from '../../telemetry/otel.js';

export type AuthSpanAttributes = Record<string, string | number | boolean | undefined>;

const ALLOWED_SAFE_ATTRIBUTE_KEYS = new Set([
  'auth.operation',
  'auth.role',
  'auth.outcome',
  'auth.failure_reason',
  'auth.user_id',
  'auth.session_id',
  'auth.token_type',
  'auth.required_role',
  'auth.required_permission',
  'db.operation',
  'db.table',
]);

function filterSafeAttributes(attributes?: AuthSpanAttributes): Record<string, string | number | boolean> {
  const safe: Record<string, string | number | boolean> = {};
  if (!attributes) return safe;
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== undefined && ALLOWED_SAFE_ATTRIBUTE_KEYS.has(key)) {
      safe[key] = value;
    }
  }
  return safe;
}

export function getAuthTracer() {
  return trace.getTracer(`${env.SERVICE_NAME}.auth`, env.APP_VERSION);
}

/**
 * Runs an authentication/authorization operation inside a dedicated OpenTelemetry span,
 * recording execution duration (`auth_request_duration`) and strictly sanitized attributes.
 * Never attaches passwords, hashes, raw tokens, headers, or sensitive PII.
 */
export async function withAuthSpan<T>(
  spanName: string,
  attributes: AuthSpanAttributes,
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  const tracer = getAuthTracer();
  const instruments = getTelemetryInstruments();
  const startNs = process.hrtime.bigint();
  const safeAttrs = filterSafeAttributes(attributes);

  return tracer.startActiveSpan(spanName, { attributes: safeAttrs }, async (span) => {
    let outcome = 'success';
    try {
      const result = await fn(span);
      span.setAttribute('auth.outcome', outcome);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (err) {
      outcome = 'failure';
      span.setAttribute('auth.outcome', outcome);
      span.setAttribute('auth.failure_reason', err instanceof Error ? err.name : 'UnknownError');
      // Do NOT pass raw error message to prevent leaking credentials or DB details into traces
      span.setStatus({ code: SpanStatusCode.ERROR, message: `${spanName} failed` });
      throw err;
    } finally {
      const durationMs = Number((Number(process.hrtime.bigint() - startNs) / 1_000_000).toFixed(3));
      instruments.authRequestDuration.record(durationMs, {
        'auth.operation': spanName,
        'auth.outcome': outcome,
      });
      span.end();
    }
  });
}

/**
 * Instruments a single auth database operation with a span and duration histogram.
 */
export async function withAuthDbSpan<T>(
  operation: string,
  table: string,
  fn: () => Promise<T>,
): Promise<T> {
  const tracer = getAuthTracer();
  const instruments = getTelemetryInstruments();
  const startNs = process.hrtime.bigint();

  return tracer.startActiveSpan(
    'auth.db.query',
    {
      attributes: {
        'db.operation': operation,
        'db.table': table,
      },
    },
    async (span) => {
      let outcome = 'success';
      try {
        const result = await fn();
        span.setStatus({ code: SpanStatusCode.OK });
        return result;
      } catch (err) {
        outcome = 'failure';
        span.setStatus({ code: SpanStatusCode.ERROR, message: `DB ${operation} on ${table} failed` });
        throw err;
      } finally {
        const durationMs = Number((Number(process.hrtime.bigint() - startNs) / 1_000_000).toFixed(3));
        instruments.authDbOperationDurationMs.record(durationMs, {
          'db.operation': operation,
          'db.table': table,
          'auth.outcome': outcome,
        });
        span.end();
      }
    },
  );
}

export function recordAuthLoginMetric(outcome: 'success' | 'failure', reason?: string): void {
  const instruments = getTelemetryInstruments();
  instruments.authLoginTotal.add(1, { outcome });
  if (outcome === 'failure') {
    instruments.authLoginFailureTotal.add(1, { reason: reason ?? 'invalid_credentials' });
  }
}

export function recordAuthSignupMetric(role: string, outcome: 'success' | 'failure', reason?: string): void {
  const instruments = getTelemetryInstruments();
  instruments.authSignupTotal.add(1, {
    role,
    outcome,
    ...(reason ? { reason } : {}),
  });
}

export function recordAuthTokenRefreshMetric(outcome: 'success' | 'failure', reason?: string): void {
  const instruments = getTelemetryInstruments();
  instruments.authTokenRefreshTotal.add(1, {
    outcome,
    ...(reason ? { reason } : {}),
  });
}

export function recordAuthTokenValidationFailureMetric(reason: string): void {
  const instruments = getTelemetryInstruments();
  instruments.authTokenValidationFailureTotal.add(1, { reason });
}

export function recordAuthorizationFailureMetric(reason: string, role?: string): void {
  const instruments = getTelemetryInstruments();
  instruments.authAuthorizationFailureTotal.add(1, {
    reason,
    ...(role ? { role } : {}),
  });
}
