# 🏗️ Phase 2: Complete System & Infrastructure Architecture

> **Document ID:** `SOFIYA-ARCH-002`  
> **Status:** Architecture Approved  
> **Pattern:** Modular Monolith with Multi-Tenant PostgreSQL & Micro-Frontends  
> **Target Scale:** 10,000+ Concurrent Shoppers • 500+ Active Stores • Zero Overselling

---

## 1. High-Level System Architecture

The Sofiya Bangles system is designed as a **Modular Monolith** backend serving two distinct client applications: Next.js (Web Admin & Storefront) and React Native (Mobile Shopper & Seller Companion).

```mermaid
flowchart TD
    subgraph Clients["📱 Client Applications Layer"]
        WebAdmin["💻 Web Admin Console<br/>Next.js 15 (Tailwind CSS)"]
        WebStore["🌐 Web Public Storefront<br/>Next.js 15 (SSR / SEO)"]
        MobileShopper["📱 Mobile Shopper App<br/>React Native Expo"]
        MobileSeller["📱 Mobile Seller Companion<br/>React Native Expo"]
    end

    subgraph Edge["🛡️ Edge & Network Gateway"]
        Nginx["🌐 Reverse Proxy / Load Balancer<br/>Nginx / Cloudflare (SSL Termination)"]
        RateLimiter["⏱️ DDoS & Rate Limiting<br/>Express Rate Limit / Redis"]
    end

    subgraph Backend["⚡ Authoritative Application Engine (Node.js + Express)"]
        AuthMiddleware["🔑 Token & Identity Verification"]
        TenantMiddleware["🏬 Tenant Store Isolation Filter"]
        
        subgraph CoreModules["Modular Service Boundaries"]
            CatalogMod["📦 Catalogue & Variant Module"]
            InventoryMod["📊 Inventory & Movement Ledger"]
            SalesMod["💰 Sales & Atomic Checkout"]
            ProfitMod["📈 30/70 Profit Allocation Engine"]
            WhatsAppMod["💬 WhatsApp Deep-Link Generator"]
        end
    end

    subgraph DataTier["🗄️ Persistence & Cloud Services"]
        DB[(🐘 Supabase PostgreSQL 15+<br/>ACID, RLS, Row Locks)]
        MediaCDN["🖼️ Cloudinary CDN<br/>Image Transformations & Thumbnails"]
        RedisCache["⚡ Redis (Planned Cache)<br/>Product Read Caching & Sessions"]
    end

    Clients -->|HTTPS REST| Nginx
    Nginx --> RateLimiter
    RateLimiter --> AuthMiddleware
    AuthMiddleware --> TenantMiddleware
    TenantMiddleware --> CoreModules
    CoreModules -->|PgBouncer Pool| DB
    CoreModules -->|Signed Upload API| MediaCDN
    CoreModules -.->|Read Cache| RedisCache
```

---

## 2. Layered Application Architecture

To maintain maintainability without microservice overhead, the backend code strictly adheres to a **four-layer architectural pattern**:

```mermaid
graph TD
    Routes["1. HTTP Router Layer (`src/routes/`)<br/>URL routing, method binding, middleware chaining"]
    Controllers["2. Controller Layer (`src/controllers/`)<br/>HTTP serialization, DTO mapping, status codes"]
    Services["3. Service Layer (`src/services/`)<br/>Authoritative business logic, transaction orchestration"]
    Repositories["4. Data Access Layer (`src/repositories/`)<br/>PostgreSQL queries, Prisma/Kysely/SQL queries, locks"]

    Routes --> Controllers --> Services --> Repositories
```

### Architectural Guardrails by Layer:
1. **Router Layer:** No database calls; only binds URLs to middleware and controllers.
2. **Controller Layer:** Never executes financial math or stock updates; only parses request bodies and formats responses.
3. **Service Layer:** The single source of truth for business rules (discount calculation, stock availability, profit sharing).
4. **Data Access Layer:** Enforces `FOR UPDATE` row locks, manages transactions, and talks directly to the database.

---

## 3. Multi-Tenant Data Isolation Architecture

The platform supports hundreds of independent stores while running on a single database cluster:

```mermaid
flowchart LR
    Request["Incoming Request<br/>store_id: 101"] --> TokenCheck["Validate JWT Token<br/>Extract profile_id"]
    TokenCheck --> Membership{"Check `seller_stores`<br/>Does seller belong to Store 101?"}
    Membership -- "Yes" --> Query["Execute Query with<br/>WHERE store_id = 101"]
    Membership -- "No" --> Deny["403 Forbidden<br/>Log Security Incident in audit_logs"]
```

### Tenant Isolation Levels:
1. **Application-Level Middleware (`verifyStoreAccess`):** Checks `seller_stores` before routing enters any seller controller.
2. **Database-Level Row Level Security (RLS):** Supabase PostgreSQL policies enforce that queries from authenticated roles automatically filter by the user's authorized `store_id`.

---

## 4. Scalability Architecture & Evolution Path

We intentionally avoid premature microservice distribution. Instead, we follow a proven **3-Stage Evolutionary Scaling Strategy**:

```mermaid
flowchart TD
    Stage1["Stage 1: MVP & Early Traction<br/>- Single Node.js Container<br/>- Supabase Managed PostgreSQL<br/>- Capacity: 1,000 Concurrent Users"]
    Stage2["Stage 2: Growth Phase<br/>- Stateless Node.js Containers behind Nginx<br/>- Redis read-caching for product catalogue<br/>- PgBouncer Connection Pooling<br/>- Capacity: 10,000+ Concurrent Users"]
    Stage3["Stage 3: Enterprise Scale<br/>- Horizontal Container Autoscaling (Kubernetes/ECS)<br/>- PostgreSQL Read Replicas for reporting<br/>- Dedicated background worker for async tasks<br/>- Capacity: 100,000+ Concurrent Users"]

    Stage1 --> Stage2 --> Stage3
```

### When to Introduce Each Scalability Tool:
- **Redis Caching:** Introduce when database CPU usage exceeds 40% due to repetitive public catalogue lookups.
- **PgBouncer Connection Pooling:** Implemented on Day 1 via Supabase to handle short-lived serverless and mobile connections without exhausting database process limits.
- **Background Worker (BullMQ):** Introduce when PDF generation or daily profit reconciliation reports take longer than 1 second to compute.
