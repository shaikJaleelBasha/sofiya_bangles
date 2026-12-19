# 📚 Sofiya Bangles API — Complete Logging & Observability Learning Guide

> **A Beginner-Friendly, Start-to-End Engineering Handbook & 3-Day Study Plan**  
> Understand every file, directory, dependency, request lifecycle, OpenTelemetry span, and PostgreSQL log table in `apps/api`.

![Node.js](https://img.shields.io/badge/Node.js-22%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-ESM%20Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Pino](https://img.shields.io/badge/Logger-Pino%20%2B%20pino--http-68B744?style=for-the-badge)
![OpenTelemetry](https://img.shields.io/badge/Tracing-OpenTelemetry-F5A800?style=for-the-badge&logo=opentelemetry&logoColor=white)
![Supabase](https://img.shields.io/badge/Database-Supabase%20PostgreSQL-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)

---

## 🧭 1. Where Does the Project Start? (Boot Sequence)

When you run `pnpm --filter api dev` (or `node dist/server.js` in production), execution starts at **`apps/api/src/server.ts`**.

```mermaid
flowchart TD
    Start["1. apps/api/src/server.ts<br/>(Process Entry Point)"]
    --> OTel["2. src/telemetry/otel.ts<br/>(MUST load FIRST before Express!)"]
    --> Env["3. src/config/env.ts<br/>(Loads .env / Docker secrets & validates with Zod)"]
    --> App["4. src/app.ts<br/>(Creates Express app, trust proxy, security & logging middleware)"]
    --> Routes["5. src/routes/index.ts<br/>(Mounts /api/v1/health, /auth, /seller/*, /admin/logs)"]
    --> Listen["6. app.listen(API_PORT)<br/>(Ready on port 5000 + Graceful Shutdown Hooks)"]
```

### Why is `import './telemetry/otel.js'` on Line 1 of `server.ts`?
OpenTelemetry works by **patching** Node's `http`, `express`, and `pg` modules when they are first loaded into memory.
- If `express` is imported *before* OpenTelemetry starts, Express will NOT be instrumented and requests will have no automatic spans.
- Because `apps/api` uses **ES Modules** (`"type": "module"` in `apps/api/package.json`), placing `import './telemetry/otel.js';` as the **very first import** in `src/server.ts` guarantees `initTelemetry()` runs before `src/app.ts` imports `express`.

---

## 🗂️ 2. Complete Directory & File Map (What Exists & Why)

### 2.1 Inside `apps/api/src/`

```text
apps/api/src/
├── server.ts                         # Entry point: starts OTel, starts HTTP server, handles SIGTERM/SIGINT/fatal errors
├── app.ts                            # Express app factory: trust proxy, logging middleware, helmet/cors/rate-limit, routes, error handler
├── config/
│   ├── env.ts                        # Reads .env (skipped in test mode) & /run/secrets/*, validates all settings via Zod
│   └── supabase.ts                   # Singleton Supabase admin client (service_role) + anon client factory
├── telemetry/
│   └── otel.ts                       # Initializes OpenTelemetry NodeSDK, OTel metrics (latency histogram, error counter), traceId helper
├── logging/                          # <-- CENTRALIZED OBSERVABILITY SYSTEM (used by all modules)
│   ├── index.ts                      # Single barrel export so other modules only import from '../logging/index.js'
│   ├── types/
│   │   └── logging.types.ts          # TypeScript types/unions for LogLevel, AuditAction, SecurityEventType, DB records, filters
│   ├── core/
│   │   ├── asyncContext.ts           # Node AsyncLocalStorage storing requestId, traceId, userId, userRole, IP across async calls
│   │   └── logger.ts                 # Pino logger setup (pino-pretty in dev, JSON in prod, AsyncLocalStorage mixin, sanitization hook)
│   ├── utils/
│   │   ├── sanitizer.ts              # Masks passwords/tokens/API keys/DB URLs & strips CR/LF/ANSI log injection characters
│   │   ├── ipExtractor.ts            # Extracts IPv4 & IPv6, normalizes ::ffff:, validates X-Forwarded-For against TRUSTED_PROXIES
│   │   └── userAgentParser.ts        # Parses browser, OS, and deviceType via ua-parser-js
│   ├── repositories/
│   │   └── logRepository.ts          # Reads/writes application_logs, audit_logs, security_events in Supabase (mockable for tests)
│   ├── transports/
│   │   └── databaseQueueTransport.ts # Bounded async queue: batches logs, retries with exponential backoff, drops oldest on overflow
│   ├── services/
│   │   └── loggingService.ts         # Unified facade: loggingService (app logs, recordAudit, recordSecurityEvent) & logQueryService
│   ├── errors/
│   │   └── appErrors.ts              # Typed errors: ValidationError, AuthenticationError, AuthorizationError, DatabaseError, etc.
│   └── middleware/
│       ├── requestContextMiddleware.ts # Assigns safe X-Request-Id, extracts IP & UA, starts AsyncLocalStorage context
│       ├── httpLoggerMiddleware.ts     # Wraps pino-http, measures high-res duration on finish/close (including aborts), logs & queues DB row
│       └── errorHandlerMiddleware.ts # Global catch-all error logger & standardized JSON error envelope formatter
├── middleware/
│   ├── authMiddleware.ts             # Verifies Bearer token, sets req.user + updates AsyncLocalStorage with userId/userRole
│   └── rbacMiddleware.ts             # Enforces requireRole(...) & multi-tenant verifyStoreAccess; logs ACCESS_DENIED / PERMISSION_DENIED
├── routes/
│   ├── index.ts                      # Main /api/v1 router assembling all feature routers
│   └── health.routes.ts              # GET /api/v1/health (service status, uptime, version, environment)
└── modules/
    ├── auth/
    │   ├── auth.routes.ts            # POST /login, /refresh, /logout, GET /me
    │   ├── auth.controller.ts        # Zod body validation + HTTP response formatting
    │   └── auth.service.ts           # Auth business logic + LOGIN_SUCCESS, LOGIN_FAILED, LOGOUT, TOKEN_REFRESH, INVALID_REFRESH_TOKEN
    ├── products/
    │   ├── products.routes.ts        # POST/PATCH/DELETE /api/v1/seller/products
    │   └── products.service.ts       # Product persistence + PRODUCT_CREATED, PRODUCT_UPDATED, PRODUCT_DELETED audits
    ├── inventory/
    │   └── inventory.routes.ts       # POST /api/v1/seller/inventory/adjustments + STOCK_ADDED/UPDATED/REDUCED audits
    ├── sales/
    │   └── sales.routes.ts           # POST/PATCH /api/v1/seller/sales + critical SALE_CREATED/UPDATED/CANCELLED audits
    └── admin-logs/
        └── adminLogs.routes.ts       # Admin-only endpoints: /api/v1/admin/logs, /errors, /security, /audit, /queue-metrics
```

### 2.2 Outside `apps/api/src/` (Tests, Database, Docker & Workspace)

| File | Why It Exists |
| :--- | :--- |
| `supabase/migrations/20261129155000_logging_observability_schema.sql` | Creates `application_logs`, `audit_logs`, `security_events`, indexes, RLS policies, immutability triggers, and `purge_expired_observability_logs` retention function. |
| `apps/api/tests/setupTestEnv.ts` | Forces `NODE_ENV=test`, `OTEL_ENABLED=false`, and silent console logs during automated test runs. |
| `apps/api/tests/unit/*.test.ts` | Unit tests for sanitizer, IP/proxy extraction, UA parser & prod config, queue batching/retry/overflow, and graceful shutdown. |
| `apps/api/tests/integration/loggingObservability.test.ts` | End-to-end HTTP tests via `supertest` for request logging, auth events, audit events, RBAC, DB outage resilience, aborted connections, and admin log queries. |
| `apps/api/Dockerfile` | Multi-stage Docker build (`builder` -> `dev` / `runner`) with non-root `node` user and `/api/v1/health` `HEALTHCHECK`. |
| `docker-compose.yml`, `docker-compose.staging.yml`, `docker-compose.prod.yml` | Local dev (localhost-only, `pino-pretty`), staging (`ALLOWED_HOST_IP`, JSON), and prod (`read_only`, Docker secrets `/run/secrets/*`, JSON). |
| `.env.example` & `.dockerignore` | Documents all environment variables without storing secrets; prevents `.env` / `node_modules` from entering Docker images. |
| `pnpm-workspace.yaml` & `package.json` | Fixes pnpm v12 `allowBuilds` (`esbuild`, `protobufjs`) and keeps API dependencies isolated in `apps/api/package.json`. |
| `docs/observability/LOGGING_AND_OBSERVABILITY.md` | Quick operational reference (env table, admin API filters, sample JSON outputs, SQL retention). |

---

## 📦 3. Dependencies Installed — Why & Where Each One Is Used

| Package | Why We Chose It | Where It Is Used |
| :--- | :--- | :--- |
| **`pino`** | Fastest low-overhead structured JSON logger for Node.js; never blocks the event loop like `console.log`. | `src/logging/core/logger.ts` |
| **`pino-http`** | Integrates Pino directly into Express `req`/`res` lifecycles (`req.log`, `req.id`, safe header serialization). | `src/logging/middleware/httpLoggerMiddleware.ts` |
| **`pino-pretty`** | Formats raw Pino JSON into colorful, human-readable lines during local `development` only (never in `production`). | `src/logging/core/logger.ts` (loaded as worker transport when `LOG_PRETTY=true`) |
| **`ua-parser-js`** | Accurately extracts browser, OS, and device type from `User-Agent` strings without hand-written brittle regexes. | `src/logging/utils/userAgentParser.ts` |
| **`@opentelemetry/api`** | Standard vendor-neutral API for reading the active trace/span (`trace.getActiveSpan()`) and recording metrics (`metrics.getMeter()`). | `src/telemetry/otel.ts`, `src/logging/core/logger.ts` |
| **`@opentelemetry/sdk-node`** | Wires tracing, metrics, and `AsyncLocalStorage` context propagation in one runtime SDK. | `src/telemetry/otel.ts` |
| **`@opentelemetry/resources`** & **`@opentelemetry/semantic-conventions`** | Attaches standard `service.name`, `service.version`, and `deployment.environment.name` metadata to telemetry. | `src/telemetry/otel.ts` |
| **`@opentelemetry/instrumentation-http`** | Automatically creates spans for incoming/outgoing HTTP calls (ignoring noisy `/health` checks). | `src/telemetry/otel.ts` |
| **`@opentelemetry/instrumentation-express`** | Captures Express middleware and route span timings automatically. | `src/telemetry/otel.ts` |
| **`@opentelemetry/instrumentation-pg`** | Instruments PostgreSQL queries where `pg` is used. | `src/telemetry/otel.ts` |
| **`zod`** *(already installed)* | Strict runtime validation for environment variables and query/body payloads (admin log filters, auth, products, sales). | `src/config/env.ts`, `src/modules/*` |
| **`@supabase/supabase-js`** *(already installed)* | Reuses the existing single database/auth client to persist and query `application_logs`, `audit_logs`, and `security_events`. | `src/config/supabase.ts`, `src/logging/repositories/logRepository.ts` |
| **`supertest`** *(devDependency)* | Sends real HTTP requests against the Express `app` in integration tests without binding external ports. | `tests/integration/loggingObservability.test.ts` |
| **`tsx`** *(already installed)* | Runs TypeScript files directly in dev (`tsx watch`) and executes `node:test` suites (`tsx --test`) without native `.node` addon issues on Windows. | `apps/api/package.json` (`dev`, `test`) |

---

## 🔄 4. Step-by-Step: How Every API Request Travels Through the System

Follow one real request — e.g., **`POST /api/v1/seller/sales`** — from arrival to database persistence:

```mermaid
sequenceDiagram
    autonumber
    participant Client as Client (Browser / Mobile / Curl)
    participant OTel as OpenTelemetry HTTP/Express
    participant Ctx as requestContextMiddleware
    participant HttpLog as httpLoggerMiddleware (pino-http)
    participant Auth as requireAuth & rbacMiddleware
    participant Route as sales.routes.ts
    participant Queue as DatabaseQueueTransport
    participant DB as Supabase PostgreSQL

    Client->>OTel: POST /api/v1/seller/sales + Bearer JWT
    OTel->>Ctx: Opens root span (traceId, spanId)
    Ctx->>Ctx: Generates safe X-Request-Id, extracts IPv4/IPv6 & UA, starts AsyncLocalStorage
    Ctx->>HttpLog: Enters runWithRequestContext(...)
    HttpLog->>HttpLog: Records startNs = process.hrtime.bigint() & attaches req.log
    HttpLog->>Auth: next()
    Auth->>Auth: Verifies JWT -> updates AsyncLocalStorage (userId, userRole) & checks store access
    Auth->>Route: next()
    Route->>DB: Executes sale + recordAudit(SALE_CREATED, critical: true)
    Route-->>Client: 201 Created JSON response + X-Request-Id & X-Trace-Id headers
    HttpLog-->>HttpLog: res 'finish' fires -> computes durationMs & responseSizeBytes
    HttpLog->>Queue: Logs to console (Pino) & enqueues ApplicationLogRecord
    Queue->>DB: Flushes batch asynchronously (non-blocking, with exponential retry)
```

### What Happens If Something Fails?
1. **Validation error (`ZodError`)** or **Business error (`ConflictError`, `NotFoundError`, `DatabaseError`)**:
   - Express 5 automatically forwards thrown/rejected errors to `errorHandlerMiddleware.ts`.
   - `errorHandlerMiddleware` sanitizes the error message/stack (stripping any DB passwords or Bearer JWTs), logs via `loggingService.error` or `loggingService.warn`, hides internal details in `production`, and sends a clean `{ success: false, data: null, error: { code, message, requestId } }` response.
2. **Unauthorized (`401`) or Forbidden (`403`)**:
   - `authMiddleware` or `rbacMiddleware` immediately calls `loggingService.recordSecurityEvent(...)` and `loggingService.recordAudit(...)` (`UNAUTHORIZED_ACCESS`, `ACCESS_DENIED`, or `PERMISSION_DENIED`) before passing `AuthenticationError` / `AuthorizationError` to the error handler.
3. **Client disconnects early (aborted request)**:
   - `res.once('close')` detects `!res.writableEnded`, marks `outcome: 'aborted'`, logs a `WARN` entry with the exact elapsed duration up to disconnect, and increments the OTel error counter.
4. **Database is down**:
   - `DatabaseQueueTransport` retries up to `LOG_DB_MAX_RETRIES` with exponential backoff (`retryBaseDelayMs * 2^attempt`), increments `failedBatchCount`, logs the failure to `stdout`, and **never** crashes or slows down normal API responses.

---

## 🔭 5. OpenTelemetry Explained & Where to Inspect Logs/Traces Locally

### Why OpenTelemetry + Pino Together?
Think of observability as **3 pillars**:
1. **Logs (Pino + Supabase tables)**: *"What happened?"* — detailed discrete events (`SALE_CREATED`, HTTP 500 error, `LOGIN_FAILED`).
2. **Traces (OpenTelemetry)**: *"Where did time go across layers?"* — assigns every request a global `traceId` and `spanId`.
3. **Metrics (OpenTelemetry)**: *"How healthy is the service overall?"* — aggregates `http.server.request.duration_ms` (histogram), `http.server.request.errors` (counter), and `logging.db.persistence.failures` (counter).

### How Is OpenTelemetry Wired Locally?
- `src/telemetry/otel.ts` starts `NodeSDK` automatically when `OTEL_ENABLED=true` (and `NODE_ENV !== 'test'`).
- Every Pino log and database log row automatically receives `traceId` and `spanId` via `getActiveTraceIds()` and the `mixin()` in `src/logging/core/logger.ts`.
- Every HTTP response returns two correlation headers:
  - `X-Request-Id`
  - `X-Trace-Id`

### Where Can You Check Logs, Traces & Status Locally?

| What You Want to See | Local URL / Location | Notes |
| :--- | :--- | :--- |
| **API Health Status** | `http://127.0.0.1:5000/api/v1/health` | Returns JSON status, uptime, service name, version, and `X-Request-Id` / `X-Trace-Id` headers. |
| **Live Colorful Console Logs** | Terminal running `pnpm --filter api dev` | Powered by `pino-pretty` (`timestamp`, `level`, `requestId`, `ip`, `method`, `endpoint`, `statusCode`, `durationMs`). |
| **Supabase Studio (DB Logs UI)** | `http://127.0.0.1:54323` | Open **Table Editor** -> `application_logs`, `audit_logs`, `security_events` after running `npx supabase start` & `npx supabase db push`. |
| **Admin Log Query REST API** | `http://127.0.0.1:5000/api/v1/admin/logs` *(+ `/errors`, `/security`, `/audit`, `/queue-metrics`)* | Requires an `admin` Bearer JWT token. Customers and sellers receive `403 FORBIDDEN`. |
| **Supabase Local API Gateway** | `http://127.0.0.1:54321` | Local PostgREST + Auth gateway used by `SUPABASE_URL`. |
| **Supabase Mailpit (Auth Emails)** | `http://127.0.0.1:54324` | Captures local auth emails during testing. |
| **Optional: Jaeger / Grafana OTLP UI** | `http://127.0.0.1:16686` *(if you run Jaeger locally)* | OTel SDK exports traces/metrics automatically when you set `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318` (e.g., `docker run -p 16686:16686 -p 4318:4318 jaegertracing/all-in-one`). Without a collector running, spans stay silent locally and `traceId`/`spanId` still flow into headers, Pino, and PostgreSQL. |

---

## 🗓️ 6. Your 3-Day Study Plan to Master This Codebase

### 📅 Day 1 — Boot Flow, Context & Console Logging
**Goal:** Understand how the server starts and how one request gets its ID, IP, User-Agent, and colorful console log.
1. **Read in order:**
   - `apps/api/package.json` (scripts, `"type": "module"`, dependencies)
   - `apps/api/src/server.ts` (boot order & shutdown signals)
   - `apps/api/src/config/env.ts` (Zod validation + `.env` / Docker secrets)
   - `apps/api/src/logging/core/asyncContext.ts` (`AsyncLocalStorage`)
   - `apps/api/src/logging/utils/ipExtractor.ts` & `userAgentParser.ts`
   - `apps/api/src/logging/core/logger.ts`
   - `apps/api/src/logging/middleware/requestContextMiddleware.ts` & `httpLoggerMiddleware.ts`
2. **Hands-on check:**
   ```powershell
   pnpm --filter api dev
   # In another terminal:
   curl.exe -i http://127.0.0.1:5000/api/v1/health
   ```
   Look at the `X-Request-Id` and `X-Trace-Id` response headers, and match them to the colored line in the server terminal.

### 📅 Day 2 — Security, Sanitization, Audit Trail & PostgreSQL Persistence
**Goal:** Understand how secrets are protected, how business actions become immutable audit rows, and how the async DB queue works without slowing down requests.
1. **Read in order:**
   - `apps/api/src/logging/utils/sanitizer.ts` (key redaction + CR/LF log injection protection)
   - `supabase/migrations/20261129155000_logging_observability_schema.sql` (3 tables, indexes, RLS, immutability triggers, retention)
   - `apps/api/src/logging/repositories/logRepository.ts`
   - `apps/api/src/logging/transports/databaseQueueTransport.ts` (batching, exponential backoff, overflow handling)
   - `apps/api/src/logging/services/loggingService.ts`
   - `apps/api/src/middleware/authMiddleware.ts` & `rbacMiddleware.ts`
   - `apps/api/src/modules/auth/auth.service.ts`, `products/products.service.ts`, `inventory/inventory.routes.ts`, `sales/sales.routes.ts`
2. **Hands-on check:**
   - Run `apps/api/tests/unit/sanitizer.test.ts` and `databaseQueueTransport.test.ts` mentally alongside the source code to see how every security rule and DB outage fallback is proven.

### 📅 Day 3 — OpenTelemetry, Error Handling, Admin APIs, Docker & Full Verification
**Goal:** Understand distributed tracing, centralized error responses, protected admin queries, and how dev/staging/prod Docker containers behave.
1. **Read in order:**
   - `apps/api/src/telemetry/otel.ts`
   - `apps/api/src/logging/errors/appErrors.ts` & `middleware/errorHandlerMiddleware.ts`
   - `apps/api/src/modules/admin-logs/adminLogs.routes.ts`
   - `apps/api/src/app.ts`
   - `apps/api/Dockerfile`, `docker-compose.yml`, `docker-compose.staging.yml`, `docker-compose.prod.yml`
   - `apps/api/tests/integration/loggingObservability.test.ts`
2. **Hands-on check:**
   ```powershell
   pnpm --filter api typecheck
   pnpm --filter api build
   pnpm --filter api test
   ```
   Verify all 24 tests pass (`0` failures). Once Docker Desktop is running, start Supabase (`npx supabase start`), push migrations (`npx supabase db push`), and inspect live rows in Supabase Studio (`http://127.0.0.1:54323`).

---

## ✅ 7. Quick Cheat-Sheet for Developers Adding New Features

Whenever you create a new module (for example `orders` or `reviews`):
1. **Never use `console.log`** — import `{ loggingService } from '../../logging/index.js'`.
2. **Throw typed errors** (`ValidationError`, `NotFoundError`, `AuthorizationError`, `DatabaseError`) — `errorHandlerMiddleware` logs and formats them automatically.
3. **Record audit events** for state changes via `await loggingService.recordAudit({ action: '...', entityType: '...', entityId: '...', critical: true })`.
4. **Never log raw `req.body` or `req.headers`** — rely on `httpLoggerMiddleware` and `sanitizer.ts`.
