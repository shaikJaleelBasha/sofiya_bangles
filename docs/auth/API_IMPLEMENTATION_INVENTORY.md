# API & Feature Implementation Inventory

> **Repository:** `sofiya_bangles` (`apps/api`)
> **Audit Date:** 2026-12-21
> **Authentication Mechanism:** Opaque Access Tokens (15m) + Opaque Refresh Tokens (7d), SHA-256 hashed in Supabase PostgreSQL
> **JWT Usage:** None (no JWT access tokens, no JWT refresh tokens, no `supabase.auth.*`)
> **Swagger UI Status:** NOT IMPLEMENTED (no `swagger-ui-express` / `swagger-jsdoc` installed; accurate `openapi.yaml` generated separately)

---

## 1. Summary Counts (Verified from Source Code)

| Category | Count | Source |
| :--- | ---: | :--- |
| Total `/api/v1/*` registered route handlers | **36** | `apps/api/src/routes/index.ts` |
| Additional root redirect handler (`GET /health`) | **1** | `apps/api/src/app.ts` |
| Auth & RBAC route handlers (`/api/v1/auth/*`) | **24** | `apps/api/src/modules/auth/auth.routes.ts` |
| Protected Seller resource route handlers | **6** | `products.routes.ts`, `inventory.routes.ts`, `sales.routes.ts` |
| Protected Admin observability route handlers | **5** | `adminLogs.routes.ts` |
| Health endpoint (`/api/v1/health`) | **1** | `health.routes.ts` |
| Auth/RBAC database tables | **9** | `20261221070000_opaque_auth_rbac_schema.sql` |
| Observability database tables | **3** | `20261129155000_logging_observability_schema.sql` |
| Transactional Auth RPC functions | **5** | `20261221070000_opaque_auth_rbac_schema.sql` |
| Empty placeholder migration files | **2** | `20261115023943_initial_platform_schema.sql`, `20261129074503_sofiya_bangles_schema.sql` |
| Configured platform roles | **5** | `USER`, `BUYER`, `SELLER`, `ADMIN`, `SUPER_ADMIN` |
| Configured permissions | **28** | `apps/api/src/modules/auth/auth.constants.ts` |
| Auth/RBAC middleware functions | **5** | `requireAuth`, `requireRole`, `requirePermission`, `requireOwnership`, `verifyStoreAccess` |
| Auth-specific rate limiters | **4** | `loginRateLimiter`, `signupRateLimiter`, `refreshRateLimiter`, `passwordResetRateLimiter` |
| Automated tests (passed) | **36 / 36** (8 suites) | `pnpm --filter api test` (`node v24.22.1`) |

---

## 2. Registered Routes Inventory

### A. Public Signup & Guard Routes

| Method | Full Path | Auth | Middleware | Controller | Status | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/signup/user` | None | `signupRateLimiter` | `signupUserController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/signup/buyer` | None | `signupRateLimiter` | `signupBuyerController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/signup/seller` | None | `signupRateLimiter` | `signupSellerController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/signup/admin` | None | `signupRateLimiter` | `forbiddenPrivilegedSignupController` (returns `403`) | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/signup/super_admin` | None | `signupRateLimiter` | `forbiddenPrivilegedSignupController` (returns `403`) | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/signup/super-admin` | None | `signupRateLimiter` | `forbiddenPrivilegedSignupController` (returns `403`) | IMPLEMENTED | CODE INSPECTION |
| `POST` | `/api/v1/auth/signup/:role` | None | `signupRateLimiter` | `unknownSignupRoleController` (`403` / `400`) | IMPLEMENTED | CODE INSPECTION |

### B. Login, Token Rotation & Password Recovery

| Method | Full Path | Auth | Middleware | Controller | Status | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | None | `loginRateLimiter` | `loginController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/refresh` | Refresh token (body/cookie) | `refreshRateLimiter` | `refreshTokenController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/forgot-password` | None | `passwordResetRateLimiter` | `forgotPasswordController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/reset-password` | Reset token (body) | `passwordResetRateLimiter` | `resetPasswordController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |

### C. Authenticated Account, Profile & Session Routes

| Method | Full Path | Auth | Permission | Controller | Status | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/logout` | Bearer / Cookie | Any authenticated | `logoutController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/logout-all` | Bearer / Cookie | Any authenticated | `logoutAllController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `GET` | `/api/v1/auth/me` | Bearer / Cookie | Any authenticated | `meController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `PATCH` | `/api/v1/auth/me` | Bearer / Cookie | `profile:update:own` | `updateMeController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `GET` | `/api/v1/auth/sessions` | Bearer / Cookie | `account:manage:own` | `listSessionsController` | IMPLEMENTED | CODE INSPECTION |
| `DELETE` | `/api/v1/auth/sessions/:sessionId` | Bearer / Cookie | `account:manage:own` + ownership | `revokeSessionController` | IMPLEMENTED | CODE INSPECTION |
| `POST` | `/api/v1/auth/change-password` | Bearer / Cookie | `account:manage:own` | `changePasswordController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |

### D. Administrative Provisioning & RBAC Management

| Method | Full Path | Auth | Role / Permission | Controller | Status | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/admin/bootstrap` | `X-Bootstrap-Secret` | One-time secret (0 `SUPER_ADMIN`s) | `bootstrapSuperAdminController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/admin/invitations/accept` | Invite token (body) | Invited email | `acceptAdminInvitationController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/auth/admin/invitations` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN` + `admin:invite` (`SUPER_ADMIN` for `SUPER_ADMIN` invite) | `createAdminInvitationController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `GET` | `/api/v1/auth/admin/users` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN` + `users:manage` | `listUsersController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `PATCH` | `/api/v1/auth/admin/users/:userId/role` | Bearer / Cookie | `SUPER_ADMIN` + `roles:manage` | `updateUserRoleController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `PATCH` | `/api/v1/auth/admin/users/:userId/status` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN` + `users:manage` | `updateUserStatusController` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |

### E. Other Protected & System Routes in `apps/api`

| Method | Full Path | Auth | Role / Guard | Status | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/health` | None | Redirect `307` → `/api/v1/health` | IMPLEMENTED | CODE INSPECTION |
| `GET` | `/api/v1/health` | None | Public | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/seller/products` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN`/`SELLER` + `verifyStoreAccess` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `PATCH` | `/api/v1/seller/products/:id` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN`/`SELLER` + store check | IMPLEMENTED | CODE INSPECTION |
| `DELETE` | `/api/v1/seller/products/:id` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN`/`SELLER` + store check | IMPLEMENTED | CODE INSPECTION |
| `POST` | `/api/v1/seller/inventory/adjustments` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN`/`SELLER` + `verifyStoreAccess` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `POST` | `/api/v1/seller/sales` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN`/`SELLER` + `verifyStoreAccess` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `PATCH` | `/api/v1/seller/sales/:id` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN`/`SELLER` + store check | IMPLEMENTED | CODE INSPECTION |
| `GET` | `/api/v1/admin/logs` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `GET` | `/api/v1/admin/logs/errors` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN` | IMPLEMENTED | CODE INSPECTION |
| `GET` | `/api/v1/admin/logs/security` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN` | IMPLEMENTED AND VERIFIED | AUTOMATED TESTED |
| `GET` | `/api/v1/admin/logs/audit` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN` | IMPLEMENTED | CODE INSPECTION |
| `GET` | `/api/v1/admin/logs/queue-metrics` | Bearer / Cookie | `ADMIN`/`SUPER_ADMIN` | IMPLEMENTED | CODE INSPECTION |

---

## 3. Planned / NOT IMPLEMENTED Features

| Feature | Status | Notes |
| :--- | :--- | :--- |
| Swagger UI (`/api-docs`) & `swagger-ui-express` | **NOT IMPLEMENTED** | Static `docs/auth/openapi.yaml` provided for import/future wiring |
| Email / SMS Verification Endpoints (`verify-email`, `verify-phone`) | **NOT IMPLEMENTED** | DB columns (`email_verified`, `phone_verified`) & env flags exist; delivery provider missing |
| Password Reset Email Delivery | **PARTIALLY IMPLEMENTED** | Token persistence & single-use consumption complete; SMTP/email sender not wired |
| Role & Permission CRUD APIs (`GET/POST /roles`, `GET /permissions`) | **NOT IMPLEMENTED** | Roles & 28 permissions are seeded via migration and static constants |
| Buyer Cart, Order, & Public Product Catalogue APIs | **NOT IMPLEMENTED** | RBAC permissions exist in matrix; HTTP routes not yet added |
| Direct `pg` Pool Repository | **NOT IMPLEMENTED** | Uses `SupabaseAuthRepository` (`service_role`) calling transactional PostgreSQL RPCs |
| Distributed Rate Limiting (Redis) | **NOT IMPLEMENTED** | Uses in-memory `express-rate-limit` store |
| Live Supabase PostgreSQL Integration Tests | **NOT TESTED** | Automated suite uses `InMemoryAuthRepository`; live DB migration & RPC execution pending local Supabase startup |
| Docker Node 24 Upgrade for Native Argon2id | **PARTIALLY IMPLEMENTED** | Node 24 uses built-in `crypto.argon2` (`argon2id`); `apps/api/Dockerfile` currently uses `node:22-alpine` (falls back to `scrypt`) |
