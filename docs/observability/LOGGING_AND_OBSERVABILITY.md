# Sofiya Bangles — Centralized Logging & Observability Architecture

## 1. Architecture Overview

The backend (`apps/api`) implements a centralized observability pipeline combining:
- **Pino + pino-http**: Non-blocking structured logging (`pino-pretty` in development, JSON in staging/production).
- **AsyncLocalStorage**: Request-scoped context propagation (`requestId`, `traceId`, `spanId`, `userId`, `userRole`, `ip`, `endpoint`).
- **OpenTelemetry**: Auto-instrumentation for HTTP, Express, and `pg`, initialized before application modules load (`src/telemetry/otel.ts`), plus HTTP latency histograms and error counters.
- **Bounded Database Queue Transport**: Batched async inserts into PostgreSQL/Supabase (`application_logs`, `audit_logs`, `security_events`) with exponential-backoff retry, overflow protection, and graceful shutdown draining.
- **Centralized Sanitization**: Recursive key redaction, inline credential masking, and CR/LF/ANSI log-injection stripping.

---

## 2. Environment Variables Reference

| Variable | Default | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | Runtime mode: `development`, `test`, `staging`, or `production`. |
| `API_PORT` | `5000` | HTTP port bound by Express. |
| `SERVICE_NAME` | `sofiya-bangles-api` | Service identifier attached to all logs and OTel spans. |
| `APP_VERSION` | `1.0.0` | Application release version attached to logs and OTel resource. |
| `LOG_LEVEL` | `debug` (dev) / `warn` (test) / `info` (prod) | Minimum Pino level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`). |
| `LOG_PRETTY` | `true` (dev) / `false` (prod/test) | Pretty console output; forcibly disabled in `production`. |
| `LOG_DB_ENABLED` | `true` (dev/staging/prod) | Enables asynchronous persistence to PostgreSQL/Supabase log tables. |
| `LOG_DB_BATCH_SIZE` | `50` | Maximum records flushed per database batch insert. |
| `LOG_DB_FLUSH_INTERVAL_MS` | `2000` | Periodic flush interval in milliseconds. |
| `LOG_DB_MAX_QUEUE_SIZE` | `2000` | Bounded queue capacity; oldest entry is dropped on overflow. |
| `LOG_DB_MAX_RETRIES` | `3` | Retry attempts per failed DB batch using exponential backoff. |
| `LOG_DB_RETRY_BASE_DELAY_MS` | `500` | Base delay in ms for exponential backoff (`base * 2^attempt`). |
| `LOG_RETENTION_DAYS` | `30` | Recommended retention window for `application_logs`. |
| `LOG_QUERY_MAX_DAYS` | `30` | Maximum allowed date-range window on admin log query endpoints. |
| `EXPRESS_TRUST_PROXY` | `loopback, linklocal, uniquelocal` | Express `trust proxy` setting; never blindly set to `true` on public internet. |
| `TRUSTED_PROXIES` | `127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16` | Comma-separated IPv4/IPv6 CIDRs permitted to supply `X-Forwarded-For` / `X-Real-IP`. |
| `SUPABASE_URL` | — | Supabase project or local gateway URL (`http://host.docker.internal:54321`). |
| `SUPABASE_ANON_KEY` | — | Public anon key used for user auth flows. |
| `SUPABASE_SECRET_KEY` | — | Privileged `service_role` secret key (supports `/run/secrets/*` or `*_FILE`). |
| `OTEL_ENABLED` | `true` | Enables OpenTelemetry tracing and metrics (`false` in `test` unless overridden). |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | — | Optional OTLP collector endpoint for distributed traces/metrics. |

---

## 3. IP Extraction, NAT, VPN, and Shared IP Limitations

- **Trusted Proxy Validation**: `X-Forwarded-For` and `X-Real-IP` are parsed right-to-left **only** when the direct TCP peer (`socket.remoteAddress`) matches `TRUSTED_PROXIES`. If an untrusted client sends `X-Forwarded-For`, the header is ignored and a `UNTRUSTED_PROXY_HEADER` security event is recorded.
- **IPv4 / IPv6 / Docker**: IPv4-mapped IPv6 addresses (`::ffff:192.168.1.5`) are normalized to `192.168.1.5`; native IPv6 (`::1`, `2001:db8::/32`) and Docker bridge subnets (`172.16.0.0/12`) are supported without inventing geolocation.
- **Limitations**:
  - **CGNAT & Corporate/Campus NAT**: Multiple unrelated users behind the same mobile carrier or office router share one public IPv4 address.
  - **VPNs & Tor Exit Nodes**: Observed IP represents the VPN/exit server rather than the physical device.
  - **Dynamic ISP Leases**: Residential IP addresses rotate over time; always correlate investigations using `user_id`, `request_id`, and `trace_id` rather than IP alone.

---

## 4. Protected Admin Log Query API

All endpoints require `Authorization: Bearer <token>` belonging to an authenticated `admin` user (`401` if unauthenticated, `403` + `PERMISSION_DENIED` security/audit event for `customer`/`seller`).

| Method | Endpoint | Filters Supported |
| :--- | :--- | :--- |
| `GET` | `/api/v1/admin/logs` | `level`, `statusCode`, `requestId`, `traceId`, `ipAddress`, `userId`, `endpoint`, `environment`, `from`, `to`, `page`, `pageSize` (max 100) |
| `GET` | `/api/v1/admin/logs/errors` | `statusCode`, `requestId`, `traceId`, `ipAddress`, `userId`, `endpoint`, `environment`, `from`, `to`, `page`, `pageSize` |
| `GET` | `/api/v1/admin/logs/security` | `eventType`, `severity`, `ipAddress`, `actorId`, `requestId`, `traceId`, `environment`, `from`, `to`, `page`, `pageSize` |
| `GET` | `/api/v1/admin/logs/audit` | `action`, `entityType`, `entityId`, `actorId`, `requestId`, `traceId`, `environment`, `from`, `to`, `page`, `pageSize` |
| `GET` | `/api/v1/admin/logs/queue-metrics` | Returns live queue counters (`pendingCount`, `droppedCount`, `persistedCount`, `failedBatchCount`). |

---

## 5. Sample Outputs

### Development Console (`pino-pretty`)
```text
INFO  [2026-11-29 15:59:10.124] [req:9f41b9e2-7f61-4d8a-a1d8-0a2e3c91a001] [127.0.0.1] POST /api/v1/seller/sales -> 201 (14.238ms) HTTP POST /api/v1/seller/sales completed with 201
```

### Production Console (`stdout` JSON)
```json
{"level":"INFO","time":"2026-11-29T10:29:10.124Z","service":"sofiya-bangles-api","version":"1.0.0","environment":"production","requestId":"9f41b9e2-7f61-4d8a-a1d8-0a2e3c91a001","traceId":"4bf92f3577b34da6a3ce929d0e0e4736","method":"POST","endpoint":"/api/v1/seller/sales","statusCode":201,"durationMs":14.238,"outcome":"success","ip":"203.0.113.55","ipVersion":"IPv4","userId":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","userRole":"seller","msg":"HTTP POST /api/v1/seller/sales completed with 201"}
```

### Sample Database Records
- **`application_logs`**: `level='INFO'`, `http_method='POST'`, `endpoint='/api/v1/seller/sales'`, `status_code=201`, `duration_ms=14.238`, `ip_address='203.0.113.55'`, `ip_version='IPv4'`, `browser='Chrome'`, `os='Windows'`, `device_type='desktop'`.
- **`audit_logs`**: `actor_id='bbbbbbbb-...'`, `actor_role='seller'`, `action='SALE_CREATED'`, `entity_type='sale'`, `entity_id='...'`, `status='success'`, `change_set={"quantity":2,"unit_selling_price":1500}`.
- **`security_events`**: `event_type='PERMISSION_DENIED'`, `severity='HIGH'`, `actor_id='cccccccc-...'`, `actor_role='customer'`, `endpoint='/api/v1/admin/logs'`, `ip_address='203.0.113.55'`.

---

## 6. Verification Commands

```powershell
# Typecheck & build
pnpm --filter api typecheck
pnpm --filter api build

# Run full unit & integration test suite
pnpm --filter api test

# Apply Supabase migrations (requires Docker Desktop + Supabase running)
npx supabase db push

# Local Docker development
docker compose up -d --build
docker compose logs -f api

# Staging Docker (restricted host IP)
$env:ALLOWED_HOST_IP="192.168.1.50"
docker compose -f docker-compose.staging.yml up -d --build

# Production Docker (with Docker secrets)
docker compose -f docker-compose.prod.yml up -d --build
```
