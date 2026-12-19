# 🏃 Sprint-by-Sprint Implementation Plan (8-Week Roadmap)

> **Document ID:** `SOFIYA-SPRINT-006`  
> **Structure:** 8 Sprints • 5 Days per Sprint • Explicit Tasks, Commands & Verifications

---

## 🏃 Sprint 0: Repository Analysis & Local Development Foundation

- **Duration:** Week 1, Days 1–5
- **Sprint Objective:** Establish a rock-solid, fully configured local workstation, understand Linux and Git fundamentals, configure `pnpm` workspaces, initialize the Express API server, and verify inter-workspace communication.

### Daily Schedule
- **Day 1: Workstation Setup & Toolchain Fundamentals**
  - Verify Node.js 22 LTS, Git, and Corepack pnpm 12.18.0.
  - Review terminal commands, environment variables, and filesystem hierarchies.
  - Command: `corepack enable && corepack prepare pnpm@12.18.0 --activate && pnpm -v`
- **Day 2: Monorepo Orchestration & Workspace Configuration**
  - Configure `pnpm-workspace.yaml` and root `package.json` scripts.
  - Link `packages/shared-types` and `packages/validation` to `apps/api`.
  - Command: `pnpm install`
- **Day 3: Express API Server Initialization**
  - Implement `apps/api/src/server.ts`, `app.ts`, and `src/config/environment.ts`.
  - Implement health check route `GET /api/v1/health`.
  - Command: `pnpm --filter api dev`
- **Day 4: Logging & Error Handling Foundations**
  - Add request logging middleware and standard error handling middleware.
  - Test standard JSON error response format.
- **Day 5: Verification & Sprint Retrospective**
  - Run `pnpm dev:web`, `pnpm dev:mobile`, and `pnpm dev:api` concurrently.
  - Verify all three framework starters compile without warnings.
  - Git commit: `git commit -m "feat(infra): sprint 0 complete - development environment operational"`

---

## 🏃 Sprint 1: Networking Fundamentals & Docker Containerization

- **Duration:** Week 2, Days 1–5
- **Sprint Objective:** Master networking from first principles (ports, IP addresses, DNS, reverse proxies, CORS) and build multi-stage Dockerfiles and a complete `docker-compose.yml` for local development.

### Daily Schedule
- **Day 1: Networking Fundamentals from First Principles**
  - Understand localhost, private subnets, port binding (3000, 5000, 5432), and TCP socket connections.
  - Configure CORS middleware in `apps/api` with strict origin allowlists (`WEB_URL`).
- **Day 2: Docker & Dockerfile Architecture**
  - Write multi-stage `apps/api/Dockerfile` using lightweight Alpine Linux.
  - Learn layer caching, `.dockerignore`, and non-root user execution (`USER node`).
- **Day 3: Docker Compose Multi-Container Orchestration**
  - Write root `docker-compose.yml` with services: `api`, `postgres`, `redis`, and `nginx`.
  - Configure bridge networks (`sofiya-network`) and named volumes (`sofiya-db-data`).
  - Command: `docker compose up --build -d`
- **Day 4: Nginx Reverse Proxy Configuration**
  - Configure `infrastructure/nginx/nginx.conf` routing `/api` to Express and `/` to Next.js.
  - Test unified hostname routing on `http://localhost`.
- **Day 5: Container Inspection & Health Checks**
  - Implement Docker healthchecks (`HEALTHCHECK CMD curl -f http://localhost:5000/api/v1/health || exit 1`).
  - Inspect running container processes, logs, and volume mounts.
  - Git commit: `git commit -m "feat(infra): sprint 1 complete - docker and networking operational"`

---

## 🏃 Sprint 2: PostgreSQL Database Engine & Supabase RLS

- **Duration:** Week 3, Days 1–5
- **Sprint Objective:** Install and configure Supabase PostgreSQL, write repeatable SQL migrations for the entire relational schema, establish connection pooling, and verify Row Level Security (RLS).

### Daily Schedule
- **Day 1: PostgreSQL & Supabase Local Setup**
  - Initialize local Supabase instance via CLI.
  - Configure `supabase/config.toml` ports, storage, and auth.
  - Command: `pnpm exec supabase start`
- **Day 2: Relational Schema Migrations (Part 1: Identity & Stores)**
  - Write migration `20261116000001_create_identity_and_stores.sql`.
  - Create tables: `profiles`, `user_roles`, `stores`, `sellers`, `seller_stores`.
  - Add foreign keys, UUID default generators, and check constraints.
- **Day 3: Relational Schema Migrations (Part 2: Catalogue & Inventory)**
  - Write migration `20261116000002_create_catalogue_and_inventory.sql`.
  - Create tables: `categories`, `products`, `product_variants`, `inventory_balances`, `inventory_movements`.
  - Add partial index for default variant and check constraint `quantity_on_hand >= 0`.
- **Day 4: Relational Schema Migrations (Part 3: Sales, Profit & RLS)**
  - Write migration `20261116000003_create_sales_profit_and_rls.sql`.
  - Create tables: `sales`, `sale_items`, `profit_allocations`, `reviews`, `audit_logs`.
  - Enable Row Level Security (RLS) on all tables and apply policy rules.
- **Day 5: Seed Data & Database Connection Testing**
  - Write `supabase/seed.sql` with synthetic stores, sellers, and test bangles.
  - Test server-side PostgreSQL connection pooler (PgBouncer) from Node.js.
  - Git commit: `git commit -m "feat(db): sprint 2 complete - database schema and rls operational"`

---

## 🏃 Sprint 3: Authentication, Authorization & Multi-Tenant Onboarding

- **Duration:** Week 4, Days 1–5
- **Sprint Objective:** Implement Supabase Auth integration, JWT verification middleware, role-based access control, store creation, seller onboarding, and anti-IDOR security filters.

### Daily Schedule
- **Day 1: Supabase Auth & JWT Verification Middleware**
  - Implement `apps/api/src/middleware/authenticate.ts`.
  - Verify incoming Bearer tokens and extract authenticated `profile_id`.
  - Endpoint: `GET /api/v1/auth/me`.
- **Day 2: Role-Based Access Control (RBAC)**
  - Implement `apps/api/src/middleware/requireRole.ts` enforcing `admin`, `seller`, and `customer`.
  - Write unit tests verifying that unauthorized roles receive `403 Forbidden`.
- **Day 3: Multi-Tenant Store Scoping (Anti-IDOR Middleware)**
  - Implement `apps/api/src/middleware/verifyStoreAccess.ts`.
  - Enforce that a seller can only read/write resources belonging to their assigned store in `seller_stores`.
- **Day 4: Store & Seller Management Endpoints**
  - Implement controllers and services for:
    - `POST /api/v1/admin/stores` (Create store)
    - `POST /api/v1/admin/sellers` (Invite seller)
    - `PATCH /api/v1/admin/sellers/:id/status` (Activate/suspend seller).
- **Day 5: Integration Testing & Web Admin Store Screen**
  - Write automated Supertest integration tests for tenant isolation.
  - Connect Web Admin seller onboarding screen to the API.
  - Git commit: `git commit -m "feat(auth): sprint 3 complete - auth and multi-tenancy operational"`

---

## 🏃 Sprint 4: Product Catalogue, Variants (Sizes) & Media CDN

- **Duration:** Week 5, Days 1–5
- **Sprint Objective:** Build the jewellery catalogue engine, supporting independent stock-bearing bangle sizes (2.4, 2.6, 2.8), wholesale cost concealment, and server-signed Cloudinary uploads.

### Daily Schedule
- **Day 1: Category Taxonomy API**
  - Implement `GET/POST /api/v1/categories`.
  - Enforce unique slugs and parent-child hierarchy support.
- **Day 2: Product & Variant Data Model Service**
  - Implement `POST /api/v1/seller/products` and `PATCH /api/v1/seller/products/:id`.
  - Support creation of parent product alongside multiple variants with independent SKUs, prices, and stock.
- **Day 3: Confidential Cost Concealment & DTO Sanitizer**
  - Implement `apps/api/src/utils/sanitizeProduct.ts`.
  - Guarantee that `cost_price` is completely stripped from public catalogue endpoints.
- **Day 4: Media CDN Upload Pipeline (Cloudinary)**
  - Implement `POST /api/v1/media/upload-signature` issuing short-lived HMAC signatures.
  - Enforce 1:1 square aspect ratio and max 5MB image payload constraints.
- **Day 5: Web & Mobile Catalogue Management Screens**
  - Implement Seller "Add Product" screen on Web Admin and Mobile.
  - Verify complete round-trip product creation with images and size variants.
  - Git commit: `git commit -m "feat(catalogue): sprint 4 complete - product and variant engine operational"`

---

## 🏃 Sprint 5: Customer Discovery, Shopping Cart & WhatsApp Enquiries

- **Duration:** Week 6, Days 1–5
- **Sprint Objective:** Implement customer-facing discovery, search by bangle size, wishlist persistence, multi-store shopping cart grouping, and dynamic WhatsApp deep-link generation.

### Daily Schedule
- **Day 1: Public Catalogue Browsing & Faceted Search**
  - Implement `GET /api/v1/products` with pagination, category filter, size filter, and price sort.
  - Add PostgreSQL text index on product title and description.
- **Day 2: Customer Favourites (Wishlist)**
  - Implement `GET/POST/DELETE /api/v1/me/likes`.
  - Verify unique constraint `(customer_id, product_id)` and ensure zero impact on inventory.
- **Day 3: Multi-Store Shopping Cart Engine**
  - Implement `GET/POST/PATCH/DELETE /api/v1/me/cart/items`.
  - Group cart items by owning store in API response for clear checkout separation.
- **Day 4: WhatsApp Deep-Link Engine**
  - Implement `POST /api/v1/enquiries` resolving target store phone from database.
  - Format structured, URL-encoded prefilled WhatsApp text.
- **Day 5: Customer UI Screens & Deep-Link Testing**
  - Implement Customer Product Detail screen with interactive size selector chips (2.4, 2.6, 2.8).
  - Verify native WhatsApp application launch on physical mobile device.
  - Git commit: `git commit -m "feat(customer): sprint 5 complete - discovery, cart and whatsapp operational"`

---

## 🏃 Sprint 6: Atomic Sales Recording & Dual-Layer Inventory Ledger

- **Duration:** Week 7, Days 1–5
- **Sprint Objective:** Build the mission-critical commerce transaction. Implement row-level locking (`SELECT ... FOR UPDATE`), atomic inventory balance decrement, immutable movement logging, and zero negative stock enforcement.

### Daily Schedule
- **Day 1: Inventory Balances & Movement Ledger API**
  - Implement `GET /api/v1/seller/inventory` and `POST /api/v1/seller/inventory/adjustments`.
  - Read fast balance counters and append-only movement audit logs.
- **Day 2: Atomic Sale Database Transaction**
  - Implement `POST /api/v1/seller/sales` within an atomic PostgreSQL transaction.
  - Lock target variant row (`FOR UPDATE`), check available stock, insert `sales` and `sale_items`, decrement `inventory_balances`, and insert `inventory_movements`.
- **Day 3: Concurrency & Stress Testing**
  - Write automated race-condition tests simulating simultaneous purchases of the last available unit.
  - Verify zero negative stock and clean rejection for the second caller.
- **Day 4: Sale Cancellation & Return Restocking**
  - Implement return workflow creating positive movement entries only for inspected, sellable items.
- **Day 5: Seller Mobile Sale Recording Screen**
  - Wire Seller Mobile "New Sale" screen to API; test end-to-end sale flow in under 15 seconds.
  - Git commit: `git commit -m "feat(sales): sprint 6 complete - atomic sales and inventory ledger operational"`

---

## 🏃 Sprint 7: 30/70 Profit Allocation Engine, Reports & Verified Reviews

- **Duration:** Week 8, Days 1–5
- **Sprint Objective:** Implement the automated 30% Admin / 70% Seller distributable profit split engine, financial reports, verified-purchase review gates, and production readiness hardening.

### Daily Schedule
- **Day 1: Profit Allocation Engine**
  - Implement automatic creation of Admin (30%) and Seller (70%) rows in `profit_allocations` upon sale creation.
  - Enforce deterministic rounding to guarantee 100% reconciliation.
- **Day 2: Admin & Seller Financial Reports API**
  - Implement `GET /api/v1/admin/reports/profit` and `GET /api/v1/seller/reports/profit`.
  - Group metrics by store, date range, and product SKU.
- **Day 3: Verified Customer Reviews**
  - Implement `POST /api/v1/reviews` with check verifying that the customer completed a sale for that product.
  - Add 1–5 star ratings and compute aggregate product review averages.
- **Day 4: Web Admin Profit Dashboard & Analytics**
  - Build consolidated financial dashboard on Web Admin with tabular figures.
- **Day 5: Final Hardening, Backups & Production Readiness Audit**
  - Configure production Nginx reverse proxy with SSL, execute load tests, verify automated PostgreSQL backup scripts, and complete documentation sign-off.
  - Git commit: `git commit -m "feat(release): sprint 7 complete - platform fully integrated, hardened and production-ready"`
