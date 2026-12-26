# Sofiya Bangles — Opaque Token Authentication & Authorization Module

Production-ready **opaque token-based** Authentication, Session Management, and Role-Based Access Control (RBAC) for `apps/api` (`Express 5 + TypeScript ESM`), backed by **Supabase PostgreSQL** and instrumented with **OpenTelemetry**.

---

## 1. Project Overview

This module replaces the previous Supabase Auth JWT integration with a **fully opaque, stateful, revocable authentication architecture**:

- **Opaque Access Tokens** (`sb_at_<base64url>`, 256-bit CSPRNG, 15-minute TTL)
- **Opaque Refresh Tokens** (`sb_rt_<base64url>`, 256-bit CSPRNG, 7-day TTL, rotating + reuse detection)
- **SHA-256 Token Hashing** — raw tokens are returned **once** to the client; only hex digests are stored in PostgreSQL
- **Password Hashing** — **Argon2id** (native Node.js `crypto.argon2` on Node 24+, PHC format `$argon2id$v=19$m=65536,t=3,p=1$...`) with automatic memory-hard **`scrypt`** fallback on older runtimes (e.g., Node 22)
- **5 Platform Roles (RBAC):** `USER`, `BUYER`, `SELLER`, `ADMIN`, `SUPER_ADMIN`
- **Database Transactions:** Atomic refresh token rotation, reuse detection, session revocation, and password reset consumption via PostgreSQL `SECURITY DEFINER` RPC functions with `FOR UPDATE` locks
- **Observability:** OpenTelemetry spans, exact auth metrics, structured Pino logs, and immutable `audit_logs` / `security_events`

---

## 2. Authentication Architecture

```mermaid
flowchart LR
    Client["Web / Mobile / CLI Client"] -->|Authorization: Bearer sb_at_...| API["Express API Gateway"]
    API -->|1. Extract & SHA-256 Hash| Crypto["auth.crypto.ts"]
    Crypto -->|2. Lookup hash, expiry, revocation| DB[("Supabase PostgreSQL\n(service_role only)")]
    DB -->|3. Verify session ACTIVE & user ACTIVE| AuthMW["authMiddleware.ts"]
    AuthMW -->|4. Load role + permissions + storeIds| RBAC["rbacMiddleware.ts"]
    RBAC -->|5. Execute handler & emit OTel spans| Route["Protected Route"]
```

### Why Opaque Tokens (and Why JWT Is NOT Used)

| Property | Opaque Tokens (Implemented) | JWT (Explicitly Forbidden) |
| :--- | :--- | :--- |
| Token Contents | Pure CSPRNG random bytes (`>= 256` bits). Zero claims. | Base64-encoded user ID, email, role, permissions |
| Database Storage | SHA-256 hash only (`token_hash`) | Stateless by default (hard to revoke) |
| Instant Revocation | Immediate (logout, password change, role change, compromise) | Requires external blocklist anyway |
| Role/Permission Changes | Take effect immediately on next lookup & session revoke | Stale until token expires |
| Token Leakage Risk | Contains zero readable user metadata | Exposes claims if decoded by anyone |
| Refresh Reuse Detection | Native via `token_family_id` + `replaced_by_token_id` | Complex bolt-on state |

**Not used anywhere in this system:**
- No JWT access tokens or JWT refresh tokens
- No JWT signing, decoding, or verification middleware
- No `supabase.auth.*` JWT sessions

---

## 3. Role-Based Access Control (RBAC)

### The 5 Roles & Permissions Matrix

| Permission | `USER` | `BUYER` | `SELLER` | `ADMIN` | `SUPER_ADMIN` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `profile:read:own` | Yes | Yes | Yes | Yes | Yes |
| `profile:update:own` | Yes | Yes | Yes | Yes | Yes |
| `account:manage:own` | Yes | Yes | Yes | Yes | Yes |
| `products:browse` | — | Yes | Yes | Yes | Yes |
| `cart:manage:own` | — | Yes | — | — | — |
| `orders:create:own` / `orders:read:own` | — | Yes | — | — | — |
| `products:create:own` / `products:manage:own` | — | — | Yes | — | — |
| `inventory:manage:own` | — | — | Yes | — | — |
| `orders:read:seller` / `sales:manage:own` | — | — | Yes | — | — |
| `users:manage` / `buyers:manage` / `sellers:manage` | — | — | — | Yes | Yes |
| `products:manage:all` / `inventory:manage:all` | — | — | — | Yes | Yes |
| `orders:read:all` / `sales:manage:all` | — | — | — | Yes | Yes |
| `platform:operate` / `admin:dashboard:view` / `logs:read` | — | — | — | Yes | Yes |
| `admin:invite` (invite `ADMIN`) | — | — | — | Yes | Yes |
| `admins:manage` | — | — | — | — | Yes |
| `roles:manage` | — | — | — | — | Yes |
| `system:configure` | — | — | — | — | Yes |
| `super_admin:invite` (invite `SUPER_ADMIN`) | — | — | — | — | Yes |
| `users:delete` | — | — | — | — | Yes |

### Role Assignment Security Rules
- Public signup routes (`POST /signup/user`, `/signup/buyer`, `/signup/seller`) assign roles strictly on the server.
- `POST /signup/admin`, `POST /signup/super_admin`, and any request body attempting to inject `role`, `accountStatus`, `emailVerified`, `phoneVerified`, or `passwordHash` are rejected with `403 FORBIDDEN` and logged as `PRIVILEGE_ESCALATION_ATTEMPT`.
- `PATCH /api/v1/auth/me` strictly rejects role/status/verification tampering.
- `ADMIN` cannot invite `SUPER_ADMIN`, cannot change user roles, and cannot suspend/modify `SUPER_ADMIN` accounts.
- `SUPER_ADMIN` cannot demote themselves (prevents accidental lockout).

---

## 4. Folder Structure

```text
apps/api/src/
├── config/
│   ├── env.ts                              # Env validation (incl. auth TTLs, cookies, lockout, bootstrap secret)
│   └── supabase.ts                         # Backend service_role client (no supabase.auth usage)
├── middleware/
│   ├── authMiddleware.ts                   # Opaque Bearer/cookie token validator + CSRF guard
│   └── rbacMiddleware.ts                   # requireRole, requirePermission, requireOwnership, verifyStoreAccess
├── telemetry/
│   └── otel.ts                             # OpenTelemetry SDK + auth metrics + header redaction
└── modules/auth/
    ├── auth.constants.ts                   # 5 roles, permissions matrix, legacy alias map, token prefixes
    ├── auth.types.ts                       # Entities, DTOs, response & filter types
    ├── auth.crypto.ts                      # Argon2id/scrypt hashing, 256-bit CSPRNG, SHA-256, timingSafeEqual
    ├── auth.validation.ts                  # Zod .strict() schemas, email/phone normalization, password policy
    ├── auth.telemetry.ts                   # withAuthSpan, withAuthDbSpan, sanitized metric recorders
    ├── auth.cookies.ts                     # HttpOnly/Secure/SameSite cookie + double-submit CSRF helpers
    ├── auth.rateLimit.ts                   # Auth-specific rate limiters (login, signup, refresh, reset)
    ├── auth.repository.ts                  # AuthRepository interface + SupabaseAuthRepository (RPC transactions)
    ├── auth.service.ts                     # Signup, login, rotation, reuse detection, logout, reset, provisioning
    ├── auth.controller.ts                  # HTTP controllers & safe response envelopes
    └── auth.routes.ts                      # Express router wiring all endpoints and guards

supabase/migrations/
└── 20261221070000_opaque_auth_rbac_schema.sql

apps/api/tests/
├── helpers/inMemoryAuthRepository.ts       # Faithful in-memory AuthRepository for deterministic tests
├── unit/authCryptoAndValidation.test.ts    # Crypto, entropy, hashing, normalization, RBAC unit tests
└── integration/opaqueAuth.test.ts          # All 5 roles + scenarios A through O integration/security tests
```

---

## 5. Environment Configuration

Copy `.env.example` to `.env` and configure:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `SUPABASE_URL` | `http://127.0.0.1:54321` | Supabase API URL |
| `SUPABASE_SECRET_KEY` | *(required)* | Server-only `service_role` key. **Never expose to clients.** |
| `ACCESS_TOKEN_TTL_SECONDS` | `900` | Opaque access token expiry (15 minutes) |
| `REFRESH_TOKEN_TTL_SECONDS` | `604800` | Opaque refresh token expiry (7 days) |
| `PASSWORD_RESET_TOKEN_TTL_SECONDS` | `1800` | Single-use password reset token expiry (30 minutes) |
| `ADMIN_INVITE_TOKEN_TTL_SECONDS` | `86400` | Admin invitation expiry (24 hours) |
| `AUTH_MAX_FAILED_LOGIN_ATTEMPTS` | `5` | Consecutive failed logins before lockout |
| `AUTH_LOCKOUT_DURATION_SECONDS` | `900` | Temporary account lockout duration (15 minutes) |
| `AUTH_REQUIRE_EMAIL_VERIFICATION` | `false` | Require verified email before login |
| `AUTH_REQUIRE_PHONE_VERIFICATION` | `false` | Require verified phone before login |
| `AUTH_USE_COOKIES` | `false` | Also issue `HttpOnly` auth cookies + double-submit CSRF cookie |
| `AUTH_COOKIE_SECURE` | `true` in prod/staging | Cookie `Secure` attribute |
| `AUTH_COOKIE_SAME_SITE` | `lax` | Cookie `SameSite` attribute (`strict`, `lax`, `none`) |
| `SUPER_ADMIN_BOOTSTRAP_SECRET` | *(unset = disabled)* | One-time secret header (`X-Bootstrap-Secret`) to create first `SUPER_ADMIN` |
| `AUTH_EXPOSE_RESET_TOKEN_IN_RESPONSE` | `false` | Dev/test only; never enable in production |
| `OTEL_ENABLED` | `true` | Enable OpenTelemetry tracing & metrics |

---

## 6. Supabase Setup, RLS Architecture & Migrations

### Important RLS Security Explanation
Supabase Row Level Security (RLS) evaluates **Supabase Auth JWT claims** (`auth.uid()`). Because this project uses **custom opaque tokens** (NOT Supabase Auth JWTs), PostgreSQL RLS **cannot automatically interpret our opaque tokens**.

Therefore, our security architecture enforces **strict backend-mediated access**:
1. RLS is **enabled** on every auth table (`roles`, `permissions`, `role_permissions`, `users`, `user_sessions`, `access_tokens`, `refresh_tokens`, `password_reset_tokens`, `admin_invitations`) with **zero public policies** (deny-by-default).
2. All privileges on those tables and RPC functions are **revoked** from `PUBLIC`, `anon`, and `authenticated`.
3. Only the backend `service_role` credential (`SUPABASE_SECRET_KEY`) can access auth tables and execute transactional RPC functions.
4. `SUPABASE_SECRET_KEY` **must never** be bundled into `apps/web` or `apps/mobile`.
5. Every authorization, RBAC, permission, and ownership check is enforced inside the trusted Express API.

### Running Supabase & Migrations Locally

```powershell
# 1. Start local Supabase stack
npx supabase start

# 2. Apply all migrations (including 20261129155000 observability + 20261221070000 opaque auth)
npx supabase db reset
# OR push to linked remote project:
npx supabase db push

# 3. Copy generated API URL and service_role key into .env
npx supabase status

# 4. Start backend API
pnpm --filter api dev
```

### Database Tables Overview

| Table | Purpose |
| :--- | :--- |
| `public.roles` | 5 platform roles (`USER`, `BUYER`, `SELLER`, `ADMIN`, `SUPER_ADMIN`) with hierarchy levels |
| `public.permissions` | Granular `resource:action` permission codes |
| `public.role_permissions` | Many-to-many least-privilege mappings |
| `public.users` | User accounts with normalized unique `email` & E.164 `phone_number`, PHC `password_hash`, composite FK `(role_id, role)` |
| `public.user_sessions` | Active/revoked/expired/compromised sessions with IP, UA, device label, timestamps |
| `public.access_tokens` | SHA-256 `token_hash` only, linked to `user_id` & `session_id`, expiry & revocation |
| `public.refresh_tokens` | SHA-256 `token_hash`, `token_family_id`, `replaced_by_token_id` for rotation & reuse detection |
| `public.password_reset_tokens` | Single-use SHA-256 hashed reset tokens |
| `public.admin_invitations` | Single-use SHA-256 hashed invitations for `ADMIN` / `SUPER_ADMIN` onboarding |
| `public.audit_logs` | Existing immutable append-only audit log table (`20261129155000_logging_observability_schema.sql`) |

### Transactional PostgreSQL RPC Functions
- `public.auth_rotate_refresh_token(...)` — `FOR UPDATE` row lock, atomic rotation, reuse detection revoking entire `token_family_id` & marking session `COMPROMISED`.
- `public.auth_revoke_session(session_id, reason)` — atomically revokes a session and its access/refresh tokens.
- `public.auth_revoke_all_user_sessions(user_id, reason)` — atomically revokes all sessions/tokens for a user.
- `public.auth_consume_password_reset(token_hash, new_password_hash)` — consumes single-use reset token, updates password, clears lockouts, revokes all sessions.
- `public.auth_purge_expired_tokens(retention_days)` — retention cleanup for expired/revoked tokens & orphaned sessions.

---

## 7. Token Lifetime Timeline

Access token expiration (**15 minutes**) and refresh token expiration (**7 days**) are **completely independent**:

| Time | Event | Access Token (15m) | Refresh Token (7d) | Session |
| :--- | :--- | :--- | :--- | :--- |
| `T = 00:00` | User calls `POST /api/v1/auth/login` | `AT1` issued (expires `T + 15m`) | `RT1` issued (expires `T + 7d`) | `S1` created (`ACTIVE`) |
| `T = 00:10` | Client calls `GET /api/v1/auth/me` with `AT1` | Valid (`200 OK`) | Unused | `last_activity_at` updated |
| `T = 00:15` | `AT1` expires | **Expired** (`401` on protected API) | Still valid | `ACTIVE` |
| `T = 00:16` | Client calls `POST /api/v1/auth/refresh` with `RT1` | `AT1` revoked; **`AT2` issued** (expires `T + 31m`) | `RT1` revoked & linked to `RT2`; **`RT2` issued** (expires `T + 7d 16m`) | `S1` stays `ACTIVE` |
| `T = 00:17` | Attacker replays old **`RT1`** | **`AT2` revoked immediately!** | **Entire `token_family_id` revoked (`RT2` dead)!** | `S1` marked **`COMPROMISED`** |
| `T = 7d+` | Refresh token expires without refresh | Already expired | Expired (`401`) — user must log in again | `EXPIRED` |

**Other revocation cases:**
- **Logout (`POST /logout`):** revokes current session + its access/refresh tokens immediately.
- **Logout All (`POST /logout-all`):** revokes all active sessions + all tokens across all devices.
- **Password Change / Reset / Role Change / Suspension:** automatically revokes all active sessions for the user.

---

## 8. OpenTelemetry Integration

### Trace Spans Emitted
- `auth.signup`
- `auth.login`
- `auth.token.validate`
- `auth.token.refresh`
- `auth.token.revoke`
- `auth.logout`
- `auth.authorization.check`
- `auth.db.query`
- `auth.password.change`
- `auth.password.forgot`
- `auth.password.reset`
- `auth.admin.provision`

### Metrics Exported
- `auth_login_total` (Counter, attrs: `outcome`)
- `auth_login_failure_total` (Counter, attrs: `reason`)
- `auth_signup_total` (Counter, attrs: `role`, `outcome`, `reason?`)
- `auth_token_refresh_total` (Counter, attrs: `outcome`, `reason?`)
- `auth_token_validation_failure_total` (Counter, attrs: `reason`)
- `auth_authorization_failure_total` (Counter, attrs: `reason`, `role?`)
- `auth_request_duration` (Histogram, `ms`, attrs: `auth.operation`, `auth.outcome`)
- `auth_db_operation_duration_ms` (Histogram, `ms`, attrs: `db.operation`, `db.table`, `auth.outcome`)

### Credential Safety Guarantees
- Span attributes are allowlisted (`auth.operation`, `auth.role`, `auth.outcome`, `auth.failure_reason`, `auth.user_id`, `auth.session_id`, `auth.token_type`, `db.operation`, `db.table`).
- Passwords, password hashes, raw tokens, token hashes, emails, phone numbers, `Authorization`, `Cookie`, `X-CSRF-Token`, and `X-Bootstrap-Secret` headers are **never** attached to spans, metrics, or logs.
- `HttpInstrumentation` is configured with empty `requestHeaders` / `responseHeaders` allowlists, and `PgInstrumentation` has `enhancedDatabaseReporting: false`.

---

## 9. Complete API Endpoint Documentation

Base URL: `http://localhost:5000/api/v1/auth`

| Method | Endpoint | Auth / Token | Role / Permission | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/signup/user` | None | Public | Register `USER` account |
| `POST` | `/signup/buyer` | None | Public | Register `BUYER` account |
| `POST` | `/signup/seller` | None | Public | Register `SELLER` account |
| `POST` | `/signup/admin` | None | **Blocked (`403`)** | Explicitly rejects public `ADMIN` signup |
| `POST` | `/signup/super_admin` | None | **Blocked (`403`)** | Explicitly rejects public `SUPER_ADMIN` signup |
| `POST` | `/login` | None | Public | Authenticate and issue opaque access + refresh tokens |
| `POST` | `/refresh` | Refresh token (body or cookie) | Public | Rotate refresh + access tokens atomically |
| `POST` | `/forgot-password` | None | Public | Non-enumerating password reset request |
| `POST` | `/reset-password` | Reset token (body) | Public | Consume single-use reset token & revoke all sessions |
| `POST` | `/logout` | Bearer access token | Any authenticated | Revoke current session & its tokens |
| `POST` | `/logout-all` | Bearer access token | Any authenticated | Revoke all active sessions for user |
| `GET` | `/me` | Bearer access token | Any authenticated | Current user, role, permissions, session ID |
| `PATCH` | `/me` | Bearer access token | `profile:update:own` | Update `fullName` / `phoneNumber` (role tampering blocked) |
| `GET` | `/sessions` | Bearer access token | `account:manage:own` | List authenticated user's sessions |
| `DELETE` | `/sessions/:sessionId` | Bearer access token | `account:manage:own` + ownership | Revoke a specific session owned by caller |
| `POST` | `/change-password` | Bearer access token | `account:manage:own` | Verify current password, update hash, revoke all sessions |
| `POST` | `/admin/bootstrap` | `X-Bootstrap-Secret` header | One-time secret | Provision first `SUPER_ADMIN` (only when 0 exist) |
| `POST` | `/admin/invitations` | Bearer access token | `ADMIN` / `SUPER_ADMIN` + `admin:invite` | Invite `ADMIN` (or `SUPER_ADMIN` if caller is `SUPER_ADMIN`) |
| `POST` | `/admin/invitations/accept` | Invite token (body) | Invited email | Complete `ADMIN` / `SUPER_ADMIN` account creation |
| `GET` | `/admin/users` | Bearer access token | `ADMIN` / `SUPER_ADMIN` + `users:manage` | List users (paginated, safe DTOs, no hashes) |
| `PATCH` | `/admin/users/:userId/role` | Bearer access token | **`SUPER_ADMIN`** + `roles:manage` | Change user role & revoke target sessions |
| `PATCH` | `/admin/users/:userId/status` | Bearer access token | `ADMIN` / `SUPER_ADMIN` + `users:manage` | Update account status (`ADMIN` cannot touch `SUPER_ADMIN`) |

### Sample Payloads & Responses

**Signup (`POST /api/v1/auth/signup/buyer`):**
```json
{
  "fullName": "John Doe",
  "email": "john@example.com",
  "phoneNumber": "+919876543210",
  "password": "SecurePassword123"
}
```
Response (`201 Created`):
```json
{
  "success": true,
  "message": "BUYER account created successfully",
  "data": {
    "user": {
      "id": "uuid",
      "fullName": "John Doe",
      "email": "john@example.com",
      "phoneNumber": "+919876543210",
      "role": "BUYER",
      "accountStatus": "ACTIVE",
      "emailVerified": false,
      "phoneVerified": false,
      "createdAt": "2026-12-21T00:00:00.000Z",
      "updatedAt": "2026-12-21T00:00:00.000Z"
    }
  },
  "meta": null,
  "error": null
}
```

**Login (`POST /api/v1/auth/login`):**
```json
{
  "email": "john@example.com",
  "password": "SecurePassword123"
}
```
Response (`200 OK`):
```json
{
  "success": true,
  "message": "Login successful",
  "data": {
    "user": {
      "id": "USER_ID",
      "fullName": "John Doe",
      "email": "john@example.com",
      "phoneNumber": "+919876543210",
      "role": "BUYER",
      "accountStatus": "ACTIVE",
      "emailVerified": false,
      "phoneVerified": false,
      "createdAt": "...",
      "updatedAt": "..."
    },
    "accessToken": "sb_at_...",
    "refreshToken": "sb_rt_...",
    "tokenType": "Bearer",
    "expiresIn": 900,
    "refreshExpiresIn": 604800
  },
  "meta": { "sessionId": "SESSION_ID" },
  "error": null
}
```

**Error Envelope (`400` / `401` / `403` / `409` / `429` / `503`):**
```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid email or password",
    "requestId": "req-uuid"
  }
}
```

---

## 10. Manual Testing Guide (cURL / Postman)

Import [`Sofiya_Bangles_Opaque_Auth.postman_collection.json`](./Sofiya_Bangles_Opaque_Auth.postman_collection.json) into Postman or Thunder Client, or run the cURL commands below.

### Testing All 5 Roles

#### 1. `USER`
```bash
curl -X POST http://localhost:5000/api/v1/auth/signup/user \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Uma User","email":"uma@example.com","phoneNumber":"+919000000001","password":"SecurePassword123"}'
# Expected: 201 Created, data.user.role = "USER"
```

#### 2. `BUYER`
```bash
curl -X POST http://localhost:5000/api/v1/auth/signup/buyer \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Ben Buyer","email":"ben@example.com","phoneNumber":"+919000000002","password":"SecurePassword123"}'
# Expected: 201 Created, data.user.role = "BUYER"
```

#### 3. `SELLER`
```bash
curl -X POST http://localhost:5000/api/v1/auth/signup/seller \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Sam Seller","email":"sam@example.com","phoneNumber":"+919000000003","password":"SecurePassword123"}'
# Expected: 201 Created, data.user.role = "SELLER"
```

#### 4. `SUPER_ADMIN` (Public signup blocked; use protected bootstrap)
```bash
# Public signup MUST fail (403 FORBIDDEN):
curl -X POST http://localhost:5000/api/v1/auth/signup/super_admin \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Blocked","email":"no@example.com","phoneNumber":"+919000000099","password":"SecurePassword123"}'

# Authorized one-time bootstrap (requires SUPER_ADMIN_BOOTSTRAP_SECRET in .env):
curl -X POST http://localhost:5000/api/v1/auth/admin/bootstrap \
  -H "Content-Type: application/json" \
  -H "X-Bootstrap-Secret: YOUR_BOOTSTRAP_SECRET" \
  -d '{"fullName":"Root Super","email":"root@example.com","phoneNumber":"+919000000004","password":"SecurePassword123"}'
# Expected: 201 Created, data.user.role = "SUPER_ADMIN" (second call returns 409)
```

#### 5. `ADMIN` (Public signup blocked; use `SUPER_ADMIN` invitation)
```bash
# Public signup MUST fail (403 FORBIDDEN):
curl -X POST http://localhost:5000/api/v1/auth/signup/admin \
  -H "Content-Type: application/json" \
  -d '{"fullName":"Blocked","email":"no2@example.com","phoneNumber":"+919000000098","password":"SecurePassword123"}'

# Step 1: SUPER_ADMIN creates invitation
curl -X POST http://localhost:5000/api/v1/auth/admin/invitations \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $SUPER_ADMIN_TOKEN" \
  -d '{"email":"admin@example.com","role":"ADMIN"}'
# Copy data.inviteToken

# Step 2: Invited user accepts invitation
curl -X POST http://localhost:5000/api/v1/auth/admin/invitations/accept \
  -H "Content-Type: application/json" \
  -d '{"inviteToken":"INVITE_TOKEN","fullName":"Ada Admin","phoneNumber":"+919000000005","password":"SecurePassword123"}'
# Expected: 201 Created, data.user.role = "ADMIN"
```

### Verification Scenarios (A–O)

| Scenario | Command / Action | Expected Result |
| :--- | :--- | :--- |
| **A. Successful login** | `POST /login` with valid credentials | `200`, returns opaque `accessToken` (`sb_at_...`), `refreshToken` (`sb_rt_...`), `expiresIn: 900`, `refreshExpiresIn: 604800` |
| **B. Incorrect password** | `POST /login` with wrong password | `401 Invalid email or password` (locks with `429` after `AUTH_MAX_FAILED_LOGIN_ATTEMPTS`) |
| **C. Invalid email** | `POST /signup/user` with `"email": "invalid"` | `400 VALIDATION_ERROR` |
| **D. Duplicate email** | `POST /signup/buyer` with `BEN@EXAMPLE.COM` | `409 EMAIL_ALREADY_EXISTS` |
| **E. Duplicate phone** | `POST /signup/seller` with `+919000000002` | `409 PHONE_ALREADY_EXISTS` |
| **F. Expired access token** | Set `access_tokens.expires_at = now() - interval '1 minute'`, call `GET /me` | `401 UNAUTHORIZED` |
| **G. Invalid access token** | `GET /me` with `Authorization: Bearer sb_at_fake` | `401 UNAUTHORIZED` |
| **H. Refresh rotation** | `POST /refresh` with `{"refreshToken": "RT1"}` | `200`, new `AT2` & `RT2`; `AT1` revoked |
| **I. Reuse old refresh token** | `POST /refresh` again with old `RT1` | `401`, session marked `COMPROMISED`, `AT2` & `RT2` revoked, `REFRESH_TOKEN_REUSE_DETECTED` logged |
| **J. Expired refresh token** | Set `refresh_tokens.expires_at = now() - interval '1 minute'`, call `POST /refresh` | `401 UNAUTHORIZED` |
| **K. Logout** | `POST /logout` with `Authorization: Bearer $AT` | `200`, session & tokens revoked |
| **L. Use revoked token** | `GET /me` with logged-out `$AT` | `401 UNAUTHORIZED` |
| **M. ADMIN route as BUYER** | `GET /admin/users` with `$BUYER_TOKEN` | `403 FORBIDDEN` |
| **N. SUPER_ADMIN route as ADMIN** | `PATCH /admin/users/:id/role` with `$ADMIN_TOKEN` | `403 FORBIDDEN` |
| **O. Logout all devices** | Log in twice, call `POST /logout-all` | `200`, `sessionsRevoked: 2`; both tokens return `401` |

### Verifying Token Storage in Supabase SQL Editor
```sql
-- Confirm raw tokens are NEVER stored (only 64-char SHA-256 hex hashes)
SELECT id, user_id, session_id, left(token_hash, 12) AS hash_prefix, length(token_hash) AS hash_len, expires_at, revoked_at
FROM public.access_tokens ORDER BY created_at DESC LIMIT 10;

-- Confirm refresh rotation & reuse chains
SELECT id, token_family_id, replaced_by_token_id, expires_at, revoked_at
FROM public.refresh_tokens ORDER BY created_at DESC LIMIT 10;

-- Confirm Argon2id / scrypt PHC password hash format
SELECT id, email, role, left(password_hash, 25) AS hash_algo_prefix, account_status
FROM public.users ORDER BY created_at DESC LIMIT 10;
```

---

## 11. Troubleshooting & Limitations

- **`503 Database service is not configured for authentication`:** Ensure `SUPABASE_URL` and `SUPABASE_SECRET_KEY` are set in `.env`.
- **`Role "USER" is not seeded in database`:** Apply migration `20261221070000_opaque_auth_rbac_schema.sql` using `npx supabase db reset` or `npx supabase db push`.
- **Node 22 vs Node 24 password hashing:** Node 24+ uses built-in `crypto.argon2` (`$argon2id$...`). On Node 22 (current `Dockerfile`), it transparently uses memory-hard `scrypt` (`$scrypt$...`). To force Argon2id in Docker too, upgrade `Dockerfile` base image from `node:22-alpine` to `node:24-alpine`.
- **Email/SMS delivery not yet wired:** `forgot-password` creates real hashed single-use reset tokens in `password_reset_tokens` and suppresses the token in API responses unless `AUTH_EXPOSE_RESET_TOKEN_IN_RESPONSE=true` in `development`/`test`. Connect an email/SMS provider when deploying verification & reset emails.
- **Direct `pg` pool vs Supabase RPC:** Currently uses `SupabaseAuthRepository` with `service_role` calling atomic PostgreSQL `SECURITY DEFINER` RPC functions (`FOR UPDATE` locking). A direct `pg` repository can be plugged into `setAuthRepository(...)` without changing any service/controller code.
- **Rate limiting storage:** Uses in-memory `express-rate-limit` store; for multi-instance horizontal scaling, back it with Redis.
