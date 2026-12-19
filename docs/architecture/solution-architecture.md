# 🏗️ Sofiya Bangles — Technical Requirements & Solution Design (TRD)

> **System Architecture • Technology Stack • Data Flow • Security Boundaries • Deployment**  
> *Version 1.0 • 14 November 2026 • Engineering Blueprint for Web, Mobile, API & Cloud*

![Architecture](https://img.shields.io/badge/Architecture-Monorepo%20Fullstack-E8436E?style=for-the-badge)
![Backend](https://img.shields.io/badge/Backend-Node.js%20%7C%20Express%20%7C%20TypeScript-2563EB?style=for-the-badge)
![Database](https://img.shields.io/badge/Database-Supabase%20PostgreSQL-3ECF8E?style=for-the-badge)
![Mobile](https://img.shields.io/badge/Mobile-React%20Native%20Expo-black?style=for-the-badge)
![Web](https://img.shields.io/badge/Web-Next.js%20App%20Router-000000?style=for-the-badge)

---

## 🏛️ 1. Technical Overview & Architecture Goals

**Sofiya Bangles** is built as a unified cross-platform commerce solution. A single, authoritative TypeScript backend API serves both the Next.js web application (Admin Console & Customer Web Store) and the React Native mobile application (Customer App & Seller Mobile Companion).

```mermaid
flowchart TD
    subgraph Clients["📱 Client Layer"]
        WebAdmin["💻 Web Admin / Seller Console<br/>Next.js 15 (App Router)"]
        WebStore["🌐 Web Customer Storefront<br/>Next.js 15 (Tailwind CSS)"]
        MobileApp["📱 Mobile App (iOS / Android)<br/>React Native Expo"]
    end

    subgraph Gateway["🚪 API & Security Gateway"]
        API["⚡ Shared API Server<br/>Node.js + Express + TypeScript<br/>Port 5000 /api/v1"]
        AuthMiddleware["🛡️ Auth & RBAC Middleware<br/>Token Verification & Store Scoping"]
    end

    subgraph StorageEngine["🗄️ Persistence & Cloud Services"]
        Postgres["🐘 Supabase PostgreSQL<br/>Relational Engine, RLS, Triggers"]
        MediaStore["🖼️ Cloudinary / Supabase Storage<br/>Product Photography CDN"]
        WhatsAppAPI["💬 External WhatsApp<br/>Deep Linking Engine"]
    end

    Clients -->|HTTPS REST /api/v1| API
    API --> AuthMiddleware
    AuthMiddleware -->|Server Connection Pool| Postgres
    API -->|Signed Media Uploads| MediaStore
    Clients -.->|wa.me Deep Link| WhatsAppAPI
```

### Core Architecture Principles
1. **Zero-Trust Frontend:** Frontend clients must **never** be trusted with business logic. The user interface reflects available actions, but every write, stock deduction, and profit calculation is independently validated by the API.
2. **Atomic Financial Consistency:** Sales cannot be recorded through multiple loose API calls. Sale creation, inventory deduction, ledger movement, and profit split must occur within a single atomic PostgreSQL transaction.
3. **Strict Multi-Tenant Isolation:** Store owners and sellers are strictly isolated to their own store scope. An IDOR (Insecure Direct Object Reference) check prevents accessing another store's inventory or financials.

---

## 🛠️ 2. Recommended Technology Stack

| Architecture Layer | Technology Choice | Version / Preset | Architectural Rationale |
| :--- | :--- | :--- | :--- |
| **Monorepo Tooling** | `pnpm Workspaces` | `>= 12.18.0` | Fast, deterministic dependency caching across Web, Mobile, and API. |
| **Web Application** | `Next.js` + `React` | Next.js 15 / React 19 | Server-Side Rendering (SSR) for catalogue SEO + fast admin interfaces. |
| **Mobile Application**| `React Native` + `Expo` | SDK 52+ / TypeScript | Single TypeScript codebase delivering native iOS and Android experiences. |
| **Backend API** | `Node.js` + `Express` | Node 22 LTS / Express 4/5 | Lightweight, non-blocking asynchronous event loop, highly modular middleware. |
| **Database** | `PostgreSQL` | 15+ (via Supabase) | ACID compliance, row-level locking (`FOR UPDATE`), JSONB, and Supabase RLS. |
| **Authentication** | `Supabase Auth` / JWT | Managed Identity | Battle-tested session lifecycle, password hashing, and token issuing. |
| **Media Service** | `Cloudinary` / Storage | Dedicated CDN | On-the-fly thumbnail generation, automatic format optimization (WebP/AVIF). |
| **Validation** | `Zod` | `^3.23` | TypeScript-first schema validation for API request bodies and environment vars. |
| **Testing** | `Vitest` / `Supertest` | Latest LTS | Fast unit tests for profit calculation and comprehensive HTTP endpoint tests. |

---

## 🔄 3. Request Lifecycle & Execution Pipeline

Every API request traversing the system follows a predictable, fortified 8-step pipeline:

```mermaid
sequenceDiagram
    autonumber
    Client->>API Router: 1. HTTPS Request + Bearer JWT + JSON Payload
    API Router->>AuthMiddleware: 2. Validate JWT & extract profile_id
    AuthMiddleware->>RBACMiddleware: 3. Query seller_stores; enforce store permission
    RBACMiddleware->>ZodValidator: 4. Validate body types, schema constraints, numbers
    ZodValidator->>ServiceLayer: 5. Execute use-case business rules
    ServiceLayer->>DBTransaction: 6. Begin PostgreSQL Transaction (Lock rows)
    DBTransaction-->>ServiceLayer: 7. Commit & return generated IDs
    ServiceLayer-->>Client: 8. Return standardized JSON response
```

### Architectural Boundaries & Guardrails
- **No Direct Database Access from Browsers/Phones:** Web and Mobile apps never connect to PostgreSQL using privileged `service_role` credentials.
- **Client Profit Secrecy:** Product wholesale cost and profit shares are never included in public API payloads.
- **Idempotency on Sales:** Sale creation endpoints support `Idempotency-Key` headers to prevent double charges upon mobile network retries.

---

## 🗂️ 4. Monorepo Workspace Structure

```text
sofiya-bangles/
├── apps/
│   ├── web/                    # Next.js 15 Web Application (Admin & Store)
│   │   ├── src/app/            # App Router pages (/products, /admin, etc.)
│   │   ├── src/components/     # Web-specific UI components
│   │   └── src/lib/            # Web helpers and API fetchers
│   ├── mobile/                 # React Native Mobile App (Expo)
│   │   ├── src/screens/        # Native mobile screens
│   │   ├── src/components/     # Reusable native UI elements
│   │   └── src/navigation/     # React Navigation stacks & bottom tabs
│   └── api/                    # Central Node.js / Express Server
│       ├── src/config/         # Database, storage, and env config
│       ├── src/middleware/     # Auth, error handling, rate limiting
│       ├── src/routes/         # Express REST routes (/api/v1/...)
│       ├── src/controllers/    # HTTP handlers & response serialization
│       ├── src/services/       # Business logic (Sales, Inventory, Profit)
│       └── tests/              # Unit & Supertest integration suites
├── packages/
│   ├── shared-types/           # TypeScript interfaces shared across apps
│   ├── validation/             # Shared Zod schemas (catalogue, auth, sales)
│   ├── api-client/             # Shared typed HTTP client for web/mobile
│   └── ui/                     # Shared design tokens & style variables
├── docs/                       # Project documentation & visual workflows
│   ├── assets/images/          # Workflow diagrams & architecture assets
│   ├── architecture/           # Solution architecture & workflow guides
│   ├── database/               # Database design & migration guides
│   └── api/                    # API specification & endpoint contracts
├── supabase/
│   ├── migrations/             # Timestamped SQL schema migrations
│   └── seed.sql                # Synthetic development seed data
├── package.json                # Root package configuration & pnpm scripts
├── pnpm-workspace.yaml         # Monorepo workspace configuration
└── .env.example                # Canonical environment variable checklist
```

---

## 🛡️ 5. Non-Functional Requirements & Performance Targets

| Quality Attribute | Architectural Target | Technical Implementation |
| :--- | :--- | :--- |
| **API Latency** | **< 500 ms (95th percentile)** for reads | Indexed queries, selective field projections, connection pooling via PgBouncer. |
| **Transaction Integrity** | **Zero overselling** & zero orphaned records | Single database transactions using `SELECT ... FOR UPDATE` row locks on stock. |
| **Precision** | Exact currency to two decimals | PostgreSQL `NUMERIC(12,2)` used exclusively for all monetary values. |
| **High Availability** | 99.9% uptime target | Managed Supabase instance with automatic daily backups and point-in-time recovery. |
| **Mobile Fault Tolerance** | Graceful offline recovery | React Query / SWR offline caching on mobile; friendly retry states on network drop. |
| **Security Scanning** | 0 high-severity CVEs | Automated GitHub Actions CI workflow scanning dependencies via `pnpm audit`. |

---

## 🚀 6. Environment & Deployment Strategy

```mermaid
flowchart LR
    Local["💻 Local Dev<br/>Node 22 + Local Supabase CLI"] --> Staging["🧪 Staging (CI/CD)<br/>Automated Testing & Vercel Preview"]
    Staging --> Prod["🚀 Production<br/>Managed Cloud Engine + Production Supabase"]
```

### Environment Configurations

```bash
# ==============================================================================
# SOFIYA BANGLES — BACKEND ENVIRONMENT CONFIGURATION (.env)
# ==============================================================================
NODE_ENV=production
PORT=5000
API_PREFIX=/api/v1

# Supabase PostgreSQL Database (Server-side pooler)
DATABASE_URL=postgresql://postgres.xxx:pass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true
DIRECT_URL=postgresql://postgres.xxx:pass@aws-0-ap-south-1.pooler.supabase.com:5432/postgres

# Supabase Auth & Service Credentials
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI... # NEVER SHIP TO CLIENTS!

# Cloudinary Media Configuration
CLOUDINARY_CLOUD_NAME=sofiya-bangles
CLOUDINARY_API_KEY=123456789012345
CLOUDINARY_API_SECRET=your-server-side-secret

# Application URLs & CORS
WEB_URL=https://sofiya.app
MOBILE_APP_SCHEME=sofiya://
```

---

## 📅 7. Phased Implementation Roadmap

```mermaid
gantt
    title Sofiya Bangles Implementation Roadmap
    dateFormat  YYYY-MM-DD
    section Phase 1: Foundation
    Repo & Workspace Setup       :done, p1, 2026-11-01, 7d
    DB Migrations & Seed Setup   :active, p2, after p1, 7d
    section Phase 2: Core Platform
    Auth & Tenant Middleware    :p3, after p2, 7d
    Catalogue & Variants CRUD    :p4, after p3, 10d
    Media Upload Pipeline        :p5, after p4, 5d
    section Phase 3: Commerce & Sales
    Customer Discovery & Cart    :p6, after p5, 7d
    WhatsApp Deep-Link Flow      :p7, after p6, 4d
    Atomic Sale & Stock Engine   :p8, after p7, 8d
    section Phase 4: Financials & Reports
    30/70 Profit Allocation      :p9, after p8, 7d
    Admin & Seller Dashboards    :p10, after p9, 8d
    Testing, Auditing & UAT      :p11, after p10, 10d
```
