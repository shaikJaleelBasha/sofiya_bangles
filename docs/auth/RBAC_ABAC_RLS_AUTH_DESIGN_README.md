# Sofiya Bangles — RBAC, ABAC & RLS Authentication System Design (`README`)

> **Status:** `DESIGN PROPOSAL — AWAITING REVIEW BEFORE IMPLEMENTATION`
> **Target Schema:** PostgreSQL `public` schema (Supabase)
> **Auth Tokens:** Reuses the project's existing **opaque token architecture** (no JWTs, no `supabase.auth.*` sessions)
> **Roles:** **3 Core Roles** — `SUPER_ADMIN` (exactly 1), `ADMIN` (multiple), `USER` (multiple)

This document captures **everything I understood** from your requirements before writing any code. Please review the ER diagrams, workflows, ABAC/RLS rules, and the short confirmation checklist at the end. Once you approve, I will implement the migration, backend modules, tests, and documentation.

---

## 1. Requirement Summary (What I Understood)

### 1.1 The 3 Roles & Exact Cardinality

| Role | Max Count | How Created | Auth & MFA | Product Privileges | Management Privileges |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`SUPER_ADMIN`** | **Strictly 1** *(enforced in DB via partial unique index)* | One-time protected bootstrap (sets own password) | Password + **TOTP MFA** setup/verify + Change/Reset password | Add, update, and delete **own owned products** (in own store(s)) | Invite/onboard **multiple `ADMIN`s** via passwordless **Magic Link**, assign stores, manage/suspend admins, view platform audits |
| **`ADMIN`** | **Multiple** | **Magic Link onboarding** sent by `SUPER_ADMIN` (no initial password) → sets **username + password** on credentials page | Username/Email + Password + **TOTP MFA** setup/verify + **Password Reset** | Add, update, and delete **ONLY products belonging to their own store(s)** | Cannot manage `SUPER_ADMIN` or other `ADMIN`s; manages own profile, sessions, TOTP, and own store products |
| **`USER`** | **Multiple** | Public self-registration | Register & Login with credentials (TOTP optional / off by default) | **Read/browse** products from both `ADMIN` and `SUPER_ADMIN` stores, including **who owns each product** (`owner_role`, `owner_name`/`username`, `store_name`) | Manage own profile & sessions only |

### 1.2 Role & Ownership Relationship Overview

```mermaid
flowchart TD
    SA["SUPER_ADMIN (Strictly 1)\nPassword + TOTP MFA"]
    A1["ADMIN #1\nMagic Link -> Username/Password + TOTP"]
    A2["ADMIN #2\nMagic Link -> Username/Password + TOTP"]

    SAS["SUPER_ADMIN Store(s)\nowner_user_id = SUPER_ADMIN"]
    AS1["ADMIN #1 Store(s)\nowner_user_id = ADMIN #1"]
    AS2["ADMIN #2 Store(s)\nowner_user_id = ADMIN #2"]

    P0["Products (Owner: SUPER_ADMIN)"]
    P1["Products (Owner: ADMIN #1)"]
    P2["Products (Owner: ADMIN #2)"]

    U["USER(s) (Multiple)\nRegister / Login / Browse Listings"]

    SA -->|"Onboards via Magic Link"| A1
    SA -->|"Onboards via Magic Link"| A2
    SA -->|"Owns"| SAS
    A1 -->|"Owns"| AS1
    A2 -->|"Owns"| AS2

    SAS -->|"Contains"| P0
    AS1 -->|"Contains"| P1
    AS2 -->|"Contains"| P2

    U -->|"Views product + owner details"| P0
    U -->|"Views product + owner details"| P1
    U -->|"Views product + owner details"| P2
```

### 1.3 Key Difference Between `SUPER_ADMIN` and `ADMIN`
- Both `SUPER_ADMIN` and `ADMIN` have **store ownership**, **product CRUD strictly for their own owned products**, **password management**, and **TOTP MFA**.
- **Only `SUPER_ADMIN`** can onboard/invite/manage/suspend `ADMIN` accounts, assign store ownership to admins, and view system-wide administrative logs/audits.
- **Neither** an `ADMIN` nor another `ADMIN` can edit or delete products owned by `SUPER_ADMIN` or by a different `ADMIN`.

---

## 2. How This Fits Into the Existing Repository

| Area | Current State in Repo | Proposed Change |
| :--- | :--- | :--- |
| **Roles** | 5 roles (`USER`, `BUYER`, `SELLER`, `ADMIN`, `SUPER_ADMIN`) in `20261221070000_opaque_auth_rbac_schema.sql` | Consolidate to **3 roles**: `SUPER_ADMIN`, `ADMIN`, `USER` (new migration replacing/migrating role constraints & seed data) |
| **Single `SUPER_ADMIN`** | App-level bootstrap count check only | **Database-level** partial unique index: `UNIQUE (role) WHERE role = 'SUPER_ADMIN'` |
| **User Credentials** | `email`, `phone_number`, `password_hash` (no `username`) | Add unique `username` column; allow `password_hash` to be `NULL` only while `onboarding_status = 'PENDING_CREDENTIALS'` (for invited admins before they finish magic-link setup) |
| **Opaque Tokens** | SHA-256 hashed `access_tokens` (15m) & `refresh_tokens` (7d) with rotation & reuse detection | **Keep & reuse** — plus add `mfa_verified` state on `user_sessions` and a short-lived `mfa_challenges` table for the TOTP login step |
| **TOTP MFA** | Not implemented | Add `public.user_totp_factors` (encrypted secret + replay protection + hashed recovery codes) + `public.mfa_challenges` |
| **Admin Onboarding** | `admin_invitations` (token accepted with fullName/phone/password) | Upgrade to **Magic Link Onboarding** (`public.admin_onboarding_links`): passwordless link → verifies token → credentials page sets **username + password** (plus optional/required TOTP enrollment) |
| **Stores & Products Schema** | Placeholder migrations are empty (`0` bytes) | Define `public.stores`, `public.products`, and `public.store_user_links` in the `public` schema with strict ownership FKs & RLS policies |
| **Authorization** | RBAC + basic `verifyStoreAccess` | Add dedicated **ABAC policy engine** (`abacPolicy.ts`) + **PostgreSQL RLS policies** enforced via transaction-local session context (`SET LOCAL`) |
| **Logging & Audit** | `application_logs`, `audit_logs`, `security_events` already exist | **Reuse** existing immutable observability tables and add TOTP / magic-link / ABAC audit actions |

> **Important Security Note on Passwords & Secrets:** We continue using **Argon2id** (with `scrypt` fallback on Node 22) for passwords, **SHA-256** for opaque/magic/reset tokens, and **AES-256-GCM** encryption at rest for TOTP shared secrets (key stored in env variable `TOTP_ENCRYPTION_KEY`, never in DB).

---

## 3. Three-Layer Security Model: RBAC + ABAC + RLS

Every protected request passes through **all three** layers in sequence:

```mermaid
flowchart LR
    Req["Incoming Request\n(Bearer sb_at_...)"] --> Auth["Layer 0: Authentication\nHash lookup + session + active + MFA check"]
    Auth --> RBAC["Layer 1: RBAC\nRole & permission check\n(SUPER_ADMIN / ADMIN / USER)"]
    RBAC --> ABAC["Layer 2: ABAC Policy Engine\nEvaluate subject, resource, action,\nstore ownership & MFA attributes"]
    ABAC --> RLS["Layer 3: PostgreSQL RLS\nSET LOCAL app.current_user_id / role / stores\nDB enforces row-level isolation"]
    RLS --> DB[("Supabase PostgreSQL\npublic schema")]
```

### 3.1 Layer 1 — RBAC (Role-Based Access Control)

| Permission | `SUPER_ADMIN` | `ADMIN` | `USER` |
| :--- | :---: | :---: | :---: |
| `profile:read:own`, `profile:update:own`, `account:manage:own` | Yes | Yes | Yes |
| `products:read:public` *(view all active admin & super admin listings + owner details)* | Yes | Yes | Yes |
| `stores:create:own`, `stores:manage:own` | Yes | Yes | — |
| `products:create:own`, `products:update:own`, `products:delete:own` | Yes | Yes | — |
| `totp:manage:own` *(setup, verify, rotate recovery codes)* | Yes | Yes | — *(optional future)* |
| `password:reset:self` | Yes | Yes | Yes |
| `admins:onboard` *(create magic link)* | Yes | — | — |
| `admins:manage` *(list, suspend, revoke sessions, assign stores)* | Yes | — | — |
| `audit:read:all` *(view platform audit & security logs)* | Yes | — | — |

### 3.2 Layer 2 — ABAC (Attribute-Based Access Control)

RBAC answers *"Can this role ever do this?"* **ABAC** evaluates **attributes at request time**:

| Action | Subject Attributes | Resource Attributes | Context / Environment Attributes | Decision |
| :--- | :--- | :--- | :--- | :--- |
| **Create Product** | `role IN ('SUPER_ADMIN','ADMIN')`, `account_status == 'ACTIVE'`, `onboarding_status == 'COMPLETED'`, `mfa_verified == true` | `store.owner_user_id == subject.id` AND `store.status == 'ACTIVE'` | Valid active opaque session | **ALLOW** (else `403`) |
| **Update / Delete Product** | Same as above | `product.owner_user_id == subject.id` AND `product.store_id == targetStoreId` | Valid active opaque session | **ALLOW** (else `403`) |
| **Onboard Admin (Magic Link)** | `role == 'SUPER_ADMIN'`, `mfa_verified == true`, `account_status == 'ACTIVE'` | Target email not already registered; target role == `'ADMIN'` | Active session, rate limit OK | **ALLOW** (else `403`) |
| **Complete Admin Onboarding** | Valid unconsumed magic-link token | `link.expires_at > now()`, `link.used_at IS NULL`, `link.revoked_at IS NULL`, target user `onboarding_status == 'PENDING_CREDENTIALS'` | Unique `username` + strong `password` | **ALLOW** (else `400/401`) |
| **Browse / View Product Details** | `account_status == 'ACTIVE'` (`USER`, `ADMIN`, `SUPER_ADMIN`) | `product.status == 'PUBLISHED'`, `product.deleted_at IS NULL`, `store.status == 'ACTIVE'` | Owners can also view their own `DRAFT` products | **ALLOW** |
| **Enroll / Disable TOTP** | `role IN ('SUPER_ADMIN','ADMIN')`, `account_status == 'ACTIVE'` | `factor.user_id == subject.id` | Password re-verification (or valid current TOTP) | **ALLOW** |

### 3.3 Layer 3 — RLS (PostgreSQL Row Level Security in `public` Schema)

> **Critical Architectural Detail:**
> In Supabase, the `service_role` key **bypasses RLS**, and Supabase's default `auth.uid()` only understands Supabase Auth JWTs (not our opaque tokens).
>
> To have **genuine PostgreSQL-enforced RLS** with custom opaque tokens:
> 1. Keep `anon` and `authenticated` completely revoked (`REVOKE ALL`).
> 2. Introduce a restricted, non-superuser PostgreSQL role **`app_api_rls_user`** (NO `BYPASSRLS`).
> 3. For every authenticated query, the backend runs inside a transaction that sets **transaction-local** attributes:
>    ```sql
>    SET LOCAL ROLE app_api_rls_user;
>    SELECT set_config('app.current_user_id', '<uuid>', true);
>    SELECT set_config('app.current_user_role', 'ADMIN', true);
>    SELECT set_config('app.mfa_verified', 'true', true);
>    ```
> 4. PostgreSQL RLS policies on `public.stores`, `public.products`, `public.users`, etc. read `current_setting('app.current_user_id', true)` and **physically reject** cross-owner writes/deletes inside the database engine — even if a developer forgets an ABAC check in Express!
>
> *(Note: Direct `pg` Pool connection using `DATABASE_URL` makes `SET LOCAL ROLE` + `set_config` effortless; or via a wrapper RPC in Supabase if only PostgREST is available. Let's confirm which connection mode you prefer before coding!)*

#### Example RLS Policies for `public.products`
```sql
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

-- Everyone authenticated can read PUBLISHED products (or owners can read their own drafts)
CREATE POLICY products_select_policy ON public.products
  FOR SELECT TO app_api_rls_user
  USING (
    deleted_at IS NULL
    AND (
      status = 'PUBLISHED'
      OR owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    )
  );

-- Only SUPER_ADMIN or ADMIN with MFA verified can INSERT into a store they OWN
CREATE POLICY products_insert_owner_only ON public.products
  FOR INSERT TO app_api_rls_user
  WITH CHECK (
    current_setting('app.current_user_role', true) IN ('SUPER_ADMIN', 'ADMIN')
    AND current_setting('app.mfa_verified', true) = 'true'
    AND owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    AND EXISTS (
      SELECT 1 FROM public.stores s
      WHERE s.id = products.store_id
        AND s.owner_user_id = owner_user_id
        AND s.status = 'ACTIVE'
    )
  );

-- UPDATE & DELETE strictly restricted to the product's owner (same store + same owner)
CREATE POLICY products_update_owner_only ON public.products
  FOR UPDATE TO app_api_rls_user
  USING (
    owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    AND current_setting('app.current_user_role', true) IN ('SUPER_ADMIN', 'ADMIN')
    AND current_setting('app.mfa_verified', true) = 'true'
  )
  WITH CHECK (
    owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
  );

CREATE POLICY products_delete_owner_only ON public.products
  FOR DELETE TO app_api_rls_user
  USING (
    owner_user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
    AND current_setting('app.current_user_role', true) IN ('SUPER_ADMIN', 'ADMIN')
    AND current_setting('app.mfa_verified', true) = 'true'
  );
```

---

## 4. Complete `public` Schema ER Diagram

```mermaid
erDiagram
    roles ||--o{ role_permissions : grants
    permissions ||--o{ role_permissions : included_in
    roles ||--o{ users : assigns

    users ||--o{ users : "invited_by (SUPER_ADMIN -> ADMIN)"
    users ||--o| user_totp_factors : "has TOTP (SUPER_ADMIN & ADMIN)"
    users ||--o{ admin_onboarding_links : "created_by / target_user"
    users ||--o{ password_reset_tokens : requests
    users ||--o{ mfa_challenges : completes
    users ||--o{ user_sessions : owns
    users ||--o{ access_tokens : holds
    users ||--o{ refresh_tokens : holds
    user_sessions ||--o{ access_tokens : issues
    user_sessions ||--o{ refresh_tokens : issues
    refresh_tokens ||--o| refresh_tokens : replaced_by

    users ||--o{ stores : "owns (SUPER_ADMIN / ADMIN)"
    stores ||--o{ products : contains
    users ||--o{ products : "owns (owner_user_id)"
    stores ||--o{ store_user_links : "linked users"
    users ||--o{ store_user_links : "follows / belongs_to"
    stores ||--o{ admin_onboarding_links : "optional pre-assigned store"

    users ||--o{ audit_logs : actor

    roles {
        uuid id PK
        text name UK "SUPER_ADMIN | ADMIN | USER"
        int hierarchy_level UK "100 | 50 | 10"
        text description
        timestamptz created_at
    }

    permissions {
        uuid id PK
        text code UK "e.g. products:create:own"
        text resource
        text action
        text description
    }

    role_permissions {
        uuid role_id PK,FK
        uuid permission_id PK,FK
    }

    users {
        uuid id PK
        text full_name
        text username UK "nullable only before magic-link setup"
        text email UK "normalized lowercase"
        text phone_number UK "E.164 optional/nullable for invited admin"
        text password_hash "nullable while PENDING_CREDENTIALS"
        uuid role_id FK
        text role "SINGLE SUPER_ADMIN unique partial index"
        uuid created_by_user_id FK "SUPER_ADMIN who invited ADMIN"
        text account_status "ACTIVE | SUSPENDED | LOCKED | DEACTIVATED"
        text onboarding_status "PENDING_CREDENTIALS | PENDING_TOTP | COMPLETED"
        bool email_verified
        bool totp_enabled
        int failed_login_attempts
        timestamptz locked_until
        timestamptz last_login_at
        timestamptz created_at
        timestamptz updated_at
    }

    user_totp_factors {
        uuid id PK
        uuid user_id UK,FK
        text secret_encrypted "AES-256-GCM ciphertext"
        text secret_iv "96-bit nonce"
        text secret_auth_tag "GCM auth tag"
        bool is_verified
        bigint last_used_time_step "prevents OTP replay"
        jsonb recovery_codes_hash "array of SHA-256/Argon2 hashed codes"
        timestamptz verified_at
        timestamptz created_at
        timestamptz updated_at
    }

    admin_onboarding_links {
        uuid id PK
        uuid invited_by_user_id FK "SUPER_ADMIN"
        uuid target_user_id FK "nullable until accepted or pre-created"
        text email "normalized lowercase"
        text assigned_store_name "optional initial store created on accept"
        uuid assigned_store_id FK "nullable pre-created store"
        text token_hash UK "SHA-256 of CSPRNG magic link token"
        timestamptz expires_at "e.g. 24h"
        timestamptz used_at
        timestamptz revoked_at
        timestamptz created_at
    }

    mfa_challenges {
        uuid id PK
        uuid user_id FK
        text token_hash UK "SHA-256 short-lived 5m challenge token"
        text purpose "LOGIN_TOTP | TOTP_ENROLL"
        int attempts_remaining "default 5"
        timestamptz expires_at
        timestamptz consumed_at
        timestamptz created_at
    }

    password_reset_tokens {
        uuid id PK
        uuid user_id FK
        text token_hash UK "SHA-256"
        timestamptz expires_at "30m"
        timestamptz used_at
        timestamptz revoked_at
        timestamptz created_at
    }

    user_sessions {
        uuid id PK
        uuid user_id FK
        text session_status "ACTIVE | REVOKED | EXPIRED | COMPROMISED"
        bool mfa_verified
        timestamptz mfa_verified_at
        text auth_method "password | password+totp | magic_link"
        inet ip_address
        text user_agent
        timestamptz expires_at
        timestamptz revoked_at
    }

    access_tokens {
        uuid id PK
        uuid user_id FK
        uuid session_id FK
        text token_hash UK "SHA-256 (15m TTL)"
        timestamptz expires_at
        timestamptz revoked_at
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid session_id FK
        text token_hash UK "SHA-256 (7d TTL)"
        uuid token_family_id
        uuid replaced_by_token_id FK
        timestamptz expires_at
        timestamptz revoked_at
    }

    stores {
        uuid id PK
        uuid owner_user_id FK "SUPER_ADMIN or ADMIN"
        text name
        text slug UK
        text description
        text status "ACTIVE | SUSPENDED | ARCHIVED"
        timestamptz created_at
        timestamptz updated_at
    }

    store_user_links {
        uuid store_id PK,FK
        uuid user_id PK,FK
        timestamptz linked_at
    }

    products {
        uuid id PK
        uuid store_id FK
        uuid owner_user_id FK "denormalized FK matching store owner"
        text name
        text slug
        text description
        numeric price
        text currency "INR"
        int stock_quantity
        text status "DRAFT | PUBLISHED | ARCHIVED"
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }

    audit_logs {
        uuid id PK
        uuid actor_id FK
        text actor_role
        text action
        text entity_type
        text entity_id
        text status
        jsonb metadata
        timestamptz created_at
    }
```

### Key Database Constraints Highlighted
1. **Single `SUPER_ADMIN` guarantee:**
   ```sql
   CREATE UNIQUE INDEX idx_users_single_super_admin
     ON public.users (role)
     WHERE role = 'SUPER_ADMIN';
   ```
2. **Product ↔ Store owner consistency:** Composite FK on `public.stores` (`UNIQUE (id, owner_user_id)`) referenced by `public.products` (`FOREIGN KEY (store_id, owner_user_id) REFERENCES public.stores(id, owner_user_id)`). This makes it **mathematically impossible** in PostgreSQL for a product to claim a different owner than its store!
3. **Password nullable ONLY during pending admin onboarding:**
   ```sql
   CHECK (
     (onboarding_status = 'PENDING_CREDENTIALS' AND role = 'ADMIN')
     OR (password_hash IS NOT NULL AND char_length(password_hash) >= 40)
   )
   ```
4. **Product Details View for `USER`s (`public.product_catalog_view`):**
   Returns each published product joined with its store and owner identity (**never** leaking `password_hash`, `email`, `phone_number`, or TOTP secrets!):
   ```sql
   SELECT
     p.id AS product_id, p.name, p.description, p.price, p.currency, p.stock_quantity,
     p.store_id, s.name AS store_name,
     p.owner_user_id, u.full_name AS owner_name, u.username AS owner_username,
     u.role AS owner_role  -- 'ADMIN' or 'SUPER_ADMIN'
   FROM public.products p
   JOIN public.stores s ON s.id = p.store_id
   JOIN public.users u ON u.id = p.owner_user_id
   WHERE p.status = 'PUBLISHED' AND p.deleted_at IS NULL AND s.status = 'ACTIVE';
   ```

---

## 5. Key Sequence Diagrams

### 5.1 `SUPER_ADMIN` Bootstrap, TOTP Setup & MFA Login

```mermaid
sequenceDiagram
    actor SA as SUPER_ADMIN
    participant API as Express API
    participant DB as Supabase PG (public)

    Note over SA,DB: One-Time Setup (Works only when 0 SUPER_ADMINs exist)
    SA->>API: POST /auth/super-admin/bootstrap (X-Bootstrap-Secret + username/email/password)
    API->>DB: INSERT user (role=SUPER_ADMIN, onboarding_status=PENDING_TOTP)
    API-->>SA: 201 Created + limited setup session

    SA->>API: POST /auth/totp/setup
    API->>DB: Store encrypted TOTP secret (is_verified=false)
    API-->>SA: 200 OK { otpauthUri, qrCodeDataUrl, recoveryCodes }

    SA->>API: POST /auth/totp/verify-setup { code: "123456" }
    API->>DB: Mark is_verified=true, totp_enabled=true, onboarding_status=COMPLETED
    API-->>SA: 200 OK (TOTP Active!)

    Note over SA,DB: Subsequent Logins (2-Step MFA)
    SA->>API: POST /auth/login { identifier, password }
    API->>DB: Verify Argon2id password -> create 5m mfa_challenge (hashed)
    API-->>SA: 200 OK { mfaRequired: true, challengeToken: "sb_mc_..." }
    SA->>API: POST /auth/login/totp { challengeToken, code: "654321" }
    API->>DB: Verify TOTP + check last_used_time_step (anti-replay) -> issue AT + RT (mfa_verified=true)
    API-->>SA: 200 OK { user, accessToken, refreshToken }
```

### 5.2 `ADMIN` Passwordless Magic-Link Onboarding (Credentials Page Flow)

```mermaid
sequenceDiagram
    actor SA as SUPER_ADMIN
    actor A as Invited ADMIN
    participant Web as Credentials Page (UI)
    participant API as Express API
    participant DB as Supabase PG (public)

    SA->>API: POST /auth/super-admin/admins/invite { email, fullName, storeName }
    Note right of API: RBAC + ABAC + mfa_verified=true checked
    API->>DB: Create PENDING_CREDENTIALS ADMIN user + store + admin_onboarding_links(token_hash)
    API-->>SA: 201 Created { onboardingId, expiresAt, magicLinkUrl }
    API-->>A: (Email link: /admin/onboard?token=sb_ml_...)

    A->>Web: Clicks Magic Link
    Web->>API: GET /auth/admin/onboarding/verify?token=sb_ml_...
    API->>DB: Verify SHA-256 hash, not expired, not used, not revoked
    API-->>Web: 200 OK { valid: true, email, fullName, storeName }

    Note over A,Web: Credentials Setup Page (No initial password existed!)
    A->>Web: Enters desired username + strong password
    Web->>API: POST /auth/admin/onboarding/complete { token, username, password }
    API->>DB: ATOMIC TX: set username, Argon2id password_hash, mark link used_at=now(), onboarding_status=PENDING_TOTP
    API-->>Web: 200 OK + limited setup token (redirect to TOTP setup)

    A->>API: POST /auth/totp/setup -> POST /auth/totp/verify-setup
    API->>DB: totp_enabled=true, onboarding_status=COMPLETED, mfa_verified=true
    API-->>A: 200 OK (ADMIN ready to add/delete products in own store!)
```

### 5.3 Product Creation/Deletion (ABAC + RLS Ownership)

```mermaid
sequenceDiagram
    actor A1 as ADMIN #1 (Owns Store A)
    participant API as Express API
    participant DB as Supabase PG (RLS)

    A1->>API: DELETE /api/v1/products/P_OF_ADMIN_2
    API->>API: requireAuth -> verify AT + session + mfa_verified
    API->>API: RBAC -> ADMIN has products:delete:own
    API->>API: ABAC -> product.owner_user_id != ADMIN #1
    API-->>A1: 403 Forbidden (logged to security_events & audit_logs)

    Note over API,DB: Even if ABAC check were bypassed:
    API->>DB: SET LOCAL app.current_user_id = ADMIN #1; DELETE FROM products WHERE id = P_OF_ADMIN_2
    DB-->>API: 0 rows affected (blocked by RLS products_delete_owner_only!)
```

### 5.4 `USER` Registration, Login & Product Details Viewing

```mermaid
sequenceDiagram
    actor U as USER
    participant API as Express API
    participant DB as Supabase PG (public)

    U->>API: POST /auth/signup/user { fullName, username, email, phoneNumber, password }
    API->>DB: INSERT user (role=USER, onboarding_status=COMPLETED)
    API-->>U: 201 Created

    U->>API: POST /auth/login { identifier, password }
    API-->>U: 200 OK { accessToken, refreshToken } (no TOTP required)

    U->>API: GET /api/v1/products  (or GET /api/v1/products/:productId)
    API->>DB: SELECT from product_catalog_view (RLS allows PUBLISHED)
    API-->>U: 200 OK { product, store: { id, name }, owner: { id, name, username, role: "ADMIN" | "SUPER_ADMIN" } }
```

---

## 6. Proposed API Endpoints (To Be Implemented)

| Group | Method | Path | Who | Security Layers |
| :--- | :--- | :--- | :--- | :--- |
| **Super Admin** | `POST` | `/api/v1/auth/super-admin/bootstrap` | One-time secret | Bootstrap secret + single-`SUPER_ADMIN` DB index |
| **Super Admin** | `POST` | `/api/v1/auth/super-admin/admins/invite` | `SUPER_ADMIN` | Auth + MFA + RBAC + ABAC |
| **Super Admin** | `GET` | `/api/v1/auth/super-admin/admins` | `SUPER_ADMIN` | Auth + MFA + RBAC |
| **Super Admin** | `PATCH` | `/api/v1/auth/super-admin/admins/:adminId/status` | `SUPER_ADMIN` | Auth + MFA + RBAC + ABAC (revokes sessions on suspend) |
| **Admin Onboarding** | `GET` | `/api/v1/auth/admin/onboarding/verify?token=...` | Magic Link | SHA-256 hash + expiry + single-use check |
| **Admin Onboarding** | `POST` | `/api/v1/auth/admin/onboarding/complete` | Magic Link | Sets `username` + `password` atomically; marks link used |
| **TOTP MFA** | `POST` | `/api/v1/auth/totp/setup` | `SUPER_ADMIN`, `ADMIN` | Generates encrypted secret + `otpauth://` URI + recovery codes |
| **TOTP MFA** | `POST` | `/api/v1/auth/totp/verify-setup` | `SUPER_ADMIN`, `ADMIN` | Verifies 6-digit TOTP; completes onboarding |
| **TOTP MFA** | `POST` | `/api/v1/auth/login/totp` | Challenge token | Completes 2-step login (supports TOTP or recovery code) |
| **TOTP MFA** | `POST` | `/api/v1/auth/totp/disable` | `SUPER_ADMIN`, `ADMIN` | Requires password + current TOTP (optional policy) |
| **Core Auth** | `POST` | `/api/v1/auth/signup/user` | Public | Assigns `USER` strictly |
| **Core Auth** | `POST` | `/api/v1/auth/login` | Public | Accepts `email` or `username` + `password` |
| **Core Auth** | `POST` | `/api/v1/auth/refresh` | Refresh token | Atomic rotation + reuse detection |
| **Core Auth** | `POST` | `/api/v1/auth/logout`, `/logout-all` | Authenticated | Session & token revocation |
| **Core Auth** | `GET` / `PATCH` | `/api/v1/auth/me` | Authenticated | Profile (blocks role/status tampering) |
| **Core Auth** | `POST` | `/api/v1/auth/change-password`, `/forgot-password`, `/reset-password` | User / Admin / Super Admin | Argon2id + revokes all sessions |
| **Stores** | `GET` / `POST` / `PATCH` | `/api/v1/stores`, `/api/v1/stores/:storeId` | `SUPER_ADMIN`, `ADMIN` | RBAC + ABAC + RLS (own store only) |
| **Products (Owner)** | `POST` / `PATCH` / `DELETE` | `/api/v1/products`, `/api/v1/products/:productId` | `SUPER_ADMIN`, `ADMIN` | RBAC + ABAC + RLS (**own store & own product ONLY**) |
| **Products (Public/User)** | `GET` | `/api/v1/products`, `/api/v1/products/:productId` | `USER`, `ADMIN`, `SUPER_ADMIN` | Includes `store` & `owner { id, name, username, role }` |

---

## 7. Implementation Plan (After Your Approval)

1. **Migration (`supabase/migrations/..._rbac_abac_rls_three_roles.sql`)**
   - Consolidate roles to `SUPER_ADMIN`, `ADMIN`, `USER` + single-`SUPER_ADMIN` partial unique index.
   - Add `username`, `created_by_user_id`, `onboarding_status`, `totp_enabled` to `public.users`.
   - Create `public.user_totp_factors`, `public.admin_onboarding_links`, `public.mfa_challenges`, `public.stores`, `public.store_user_links`, `public.products`, and `public.product_catalog_view`.
   - Add `app_api_rls_user` role, atomic RPCs (`auth_complete_admin_onboarding`, etc.), and RLS policies on all tables.
2. **Backend Modules (`apps/api/src/`)**
   - `totp.service.ts` — RFC 6238 TOTP generation/verification (zero extra dependency using Node `crypto.createHmac('sha1', ...)` + AES-256-GCM secret encryption + base32 helper + replay check!).
   - `abac.policy.ts` — centralized, unit-testable ABAC policy engine.
   - `magicLink.service.ts` — passwordless onboarding token issuance/verification/completion.
   - `stores` & `products` modules with RBAC + ABAC + RLS context propagation.
   - Update `auth.*` constants, validation (`username` + email login), middleware (`requireMfaVerified`), controller, and routes.
3. **Tests**
   - Unit tests for TOTP (RFC 6238 vectors, skew, replay), AES-256-GCM encryption, and ABAC policy matrix.
   - Integration tests covering: single `SUPER_ADMIN` limit, `SUPER_ADMIN` bootstrap + TOTP, `ADMIN` magic-link onboarding (setting username + password + TOTP), `ADMIN` password reset, cross-owner product update/delete blocking, `USER` product listing showing owner details (`ADMIN` vs `SUPER_ADMIN`).

---

## 8. Please Confirm These 5 Decisions Before I Implement

1. **`SUPER_ADMIN` product delete scope:** Should `SUPER_ADMIN` be able to update/delete **ONLY their own owned products** (strict ownership, matching your wording), or should they also be allowed to suspend/delete an `ADMIN`'s product for moderation?
2. **TOTP enforcement:** Should TOTP be **mandatory** on every login for both `SUPER_ADMIN` and `ADMIN` (must enroll before accessing admin/product endpoints), or optional?
3. **`USER` ↔ `ADMIN`/`SUPER_ADMIN` visibility:** Should a registered `USER` see published products from **all** `ADMIN`s and the `SUPER_ADMIN` openly (default in this design), or only from stores they are explicitly linked/assigned to?
4. **Replacing the 5-role schema:** OK to migrate the existing 5-role design (`USER`, `BUYER`, `SELLER`, `ADMIN`, `SUPER_ADMIN`) down to **3 roles** (`SUPER_ADMIN`, `ADMIN`, `USER`) while keeping our **opaque tokens** + **Argon2id/SHA-256**?
5. **Magic-Link & Reset email delivery:** For now, should we return the magic link / reset link in the API response when `NODE_ENV=development` (plus pluggable mailer interface for SMTP/Resend later)?

Once you reply with your preferences (or "looks good, proceed"), I will implement the full schema migration, backend code, and tests.
