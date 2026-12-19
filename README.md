# Sofiya Bangles

Multi-tenant bangle commerce platform monorepo consisting of a Node.js/Express REST API (`apps/api`), a Next.js web application (`apps/web`), a React Native mobile application (`apps/mobile`), and Supabase PostgreSQL migrations (`supabase/`).

---

## Repository Structure

```text
sofiya-bangles/
├── apps/
│   ├── api/                 # Express 5 + TypeScript API, Pino logging, OpenTelemetry, Supabase client
│   ├── web/                 # Next.js 16 + React 19 + Tailwind CSS 4 web app (initial scaffold)
│   └── mobile/              # React Native 0.88 Android/iOS app (initial scaffold)
├── packages/                # Planned shared workspace packages (api-client, config, shared-types, ui, validation)
├── supabase/
│   ├── config.toml          # Local Supabase CLI stack configuration
│   ├── migrations/          # SQL migrations (observability schema active; commerce DDL pending)
│   └── seed.sql             # Database seed file
├── infrastructure/
│   └── scripts/
│       └── generate-env.ps1 # Generates root `.env` from `.env.example` using environment variables
├── docs/                    # Architecture, API spec, database design, roadmap, security & observability docs
├── docker-compose.yml       # Local API container (binds 127.0.0.1:5000)
├── docker-compose.staging.yml # Staging API container (configurable ALLOWED_HOST_IP)
├── docker-compose.prod.yml  # Production API container (read-only FS + Docker external secrets)
├── .env.example             # Environment template (committed; copy or generate `.env` locally)
├── package.json             # Root pnpm workspace scripts & devDependencies
└── pnpm-workspace.yaml      # pnpm workspace definition
```

---

## Prerequisites (What Developers Must Download)

| Tool | Required Version | Purpose |
| :--- | :--- | :--- |
| **Git** | Latest | Version control |
| **Node.js** | `>= 22.0.0` (`>= 22.11.0` for `apps/mobile`) | Runtime for API, Web, and Mobile tooling |
| **pnpm** | `12.18.0` (recommended via `corepack enable`) | Workspace package manager |
| **Docker Desktop** | Docker Engine `>= 24.0`, Compose `>= 2.20` | Runs local Supabase containers and API Docker builds |
| **Supabase CLI** | Included in root `devDependencies` (`^2.0.0`) | Run `npx supabase ...` for local Postgres, Auth, Studio & migrations |

### Additional Downloads Only If Working on `apps/mobile`
- **Android**: Android Studio, Android SDK, and **JDK 17**
- **iOS (macOS only)**: Xcode, CocoaPods, and Ruby Bundler (`bundle install`)

---

## Environment Variables & Keys Needed

Never commit `.env`, `.env.*` (other than `.env.example`), private certificates, or real secret keys.
Copy `.env.example` to `.env` or populate environment variables and run `pnpm --filter api gen-env`.

### 1. Required Core Keys (`apps/api` + Supabase)

| Key | Secret? | Where to Get It | Notes |
| :--- | :---: | :--- | :--- |
| `SUPABASE_URL` | No | Local: `http://127.0.0.1:54321` (or `http://host.docker.internal:54321` inside Docker). Cloud: Supabase Dashboard -> Project Settings -> API | Base URL of your Supabase API gateway |
| `SUPABASE_ANON_KEY` | No (Publishable) | Local: output of `npx supabase status` (`Publishable key` / `anon`). Cloud: Project Settings -> API | Public client key used for user authentication flows (`signInWithPassword`, `refreshSession`) |
| `SUPABASE_SECRET_KEY` | **YES (Critical)** | Local: output of `npx supabase status` (`Secret key` / `service_role`). Cloud: Project Settings -> API | Server-only privileged key that bypasses RLS. **Never expose in `apps/web` or `apps/mobile`**. Supports Docker secrets (`/run/secrets/supabase_secret_key` or `SUPABASE_SECRET_KEY_FILE`) |
| `DATABASE_URL` | **YES** | Local: `npx supabase status` (`DB URL`). Cloud: Project Settings -> Database | Optional direct PostgreSQL connection string (supports `DATABASE_URL_FILE`) |

### 2. Server, Client & Networking Variables

| Variable | Default in `.env.example` | Description |
| :--- | :--- | :--- |
| `API_PORT` | `5000` | HTTP port bound by Express |
| `NODE_ENV` | `development` | `development`, `test`, `staging`, or `production` |
| `SERVICE_NAME` | `sofiya-bangles-api` | Service name attached to logs & OpenTelemetry |
| `APP_VERSION` | `1.0.0` | Service version attached to logs & OpenTelemetry |
| `WEB_URL` | `http://localhost:3000` | Allowed CORS origin(s), comma-separated (or `*` for open CORS) |
| `MOBILE_APP_SCHEME` | `sofiya` | Deep-link scheme for mobile client |
| `EXPRESS_TRUST_PROXY` | `loopback, linklocal, uniquelocal` | Express `trust proxy` configuration |
| `TRUSTED_PROXIES` | `127.0.0.1/32,::1/128,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16` | Proxy CIDRs allowed to forward `X-Forwarded-For` / `X-Real-IP` |
| `ALLOWED_CLIENT_CIDRS` | *(empty)* | Optional client CIDR allowlist config |
| `DEV_HOST_IP` | `127.0.0.1` | Local host IP reference for LAN/mobile testing |
| `ALLOWED_HOST_IP` | `127.0.0.1` | Host IP bound by `docker-compose.staging.yml` |

### 3. Logging & OpenTelemetry Variables

| Variable | Default in `.env.example` | Description |
| :--- | :--- | :--- |
| `LOG_LEVEL` | `debug` | Pino minimum log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`) |
| `LOG_PRETTY` | `true` | Human-readable console logs in dev (forcibly `false` in `production`) |
| `LOG_DB_ENABLED` | `true` | Enables async batched log persistence to Supabase PostgreSQL |
| `LOG_DB_BATCH_SIZE` | `50` | Max records per DB batch insert |
| `LOG_DB_FLUSH_INTERVAL_MS` | `2000` | Flush interval in milliseconds |
| `LOG_DB_MAX_QUEUE_SIZE` | `2000` | Bounded queue capacity before dropping oldest entries |
| `LOG_DB_MAX_RETRIES` | `3` | Retry count with exponential backoff on DB failure |
| `LOG_DB_RETRY_BASE_DELAY_MS` | `500` | Base delay in ms for retry backoff |
| `LOG_RETENTION_DAYS` | `30` | Recommended retention window for `application_logs` |
| `LOG_QUERY_MAX_DAYS` | `30` | Max date window for `/api/v1/admin/logs` queries |
| `OTEL_ENABLED` | `true` | Enables OpenTelemetry tracing & metrics (`false` in test mode) |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | *(empty)* | Optional OTLP collector URL (e.g. `http://127.0.0.1:4318`) |
| `OTEL_METRICS_INTERVAL_MS` | `60000` | Metric export interval in milliseconds |

### 4. Optional Supabase `config.toml` Keys (Only If Enabling Optional Features)

These are referenced in `supabase/config.toml` via `env(...)` and are only required if you enable those integrations:
- `OPENAI_API_KEY` (Supabase Studio AI assistant)
- `SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN` (Twilio SMS auth, currently disabled)
- `SUPABASE_AUTH_EXTERNAL_APPLE_SECRET` (Apple OAuth, currently disabled)
- `S3_HOST`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (Experimental S3 storage)

---

## Local Developer Setup

### 1. Clone and Install Dependencies
```powershell
git clone https://github.com/shaikJaleelBasha/sofiya_bangles.git
cd sofiya_bangles
corepack enable
pnpm install
```

### 2. Start Local Supabase & Retrieve Keys
Make sure **Docker Desktop** is running, then start Supabase and inspect the local keys:
```powershell
npx supabase start
npx supabase status
```
Apply database migrations:
```powershell
npx supabase db push
```
- Supabase Studio UI: `http://127.0.0.1:54323`
- Supabase Local API Gateway: `http://127.0.0.1:54321`
- Mailpit (local auth email inbox): `http://127.0.0.1:54324`

### 3. Configure `.env`
Either copy `.env.example` to `.env` and fill in `SUPABASE_ANON_KEY` and `SUPABASE_SECRET_KEY` from `npx supabase status`, or generate `.env` via PowerShell:
```powershell
$env:SUPABASE_ANON_KEY="<paste-local-anon-or-publishable-key>"
$env:SUPABASE_SECRET_KEY="<paste-local-secret-or-service-role-key>"
pnpm --filter api gen-env
```
*(If running the API inside Docker Compose instead of directly on the host, set `SUPABASE_URL=http://host.docker.internal:54321` in `.env`.)*

### 4. Run Services Locally
```powershell
# Start API (http://127.0.0.1:5000)
pnpm dev:api

# Start Web (http://localhost:3000)
pnpm dev:web

# Start Mobile Metro bundler
pnpm dev:mobile
```

### 5. Run Verification Checks
```powershell
pnpm --filter api typecheck
pnpm --filter api build
pnpm --filter api test
pnpm --filter web lint
```

---

## Docker Setup (Dev / Staging / Production)

- **Local Dev (binds `127.0.0.1:5000`)**:
  ```powershell
  docker compose up -d --build
  ```
- **Staging (binds `${ALLOWED_HOST_IP}:5000`)**:
  ```powershell
  $env:ALLOWED_HOST_IP="192.168.1.50"
  docker compose -f docker-compose.staging.yml up -d --build
  ```
- **Production (read-only container + external Docker secrets)**:
  Create external Docker secrets `supabase_url`, `supabase_anon_key`, and `supabase_secret_key`, then run:
  ```powershell
  docker compose -f docker-compose.prod.yml up -d --build
  ```

---

## Current Baseline Status & Notes for Contributors

- **`apps/api`**: Express 5 API foundation, Pino + OpenTelemetry + Supabase async log persistence (`application_logs`, `audit_logs`, `security_events`), auth/RBAC middleware, and unit/integration test suite (`24` tests).
- **`supabase/migrations`**: `20261129155000_logging_observability_schema.sql` is implemented; `20261115023943_initial_platform_schema.sql` and `20261129074503_sofiya_bangles_schema.sql` are currently empty placeholders pending Sprint 2 commerce DDL.
- **`apps/web` & `apps/mobile`**: Initial Next.js and React Native scaffolds.
- **`apps/mobile/android/app/debug.keystore`**: Standard React Native Android debug keystore (for local debug builds only; never use for production Play Store signing).
- **More Documentation**: See [`docs/README.md`](./docs/README.md) and [`apps/api/README.md`](./apps/api/README.md).
