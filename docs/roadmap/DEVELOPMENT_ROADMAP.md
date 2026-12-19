# 🗺️ Master 2-Month Development & Engineering Roadmap

> **Document ID:** `SOFIYA-ROADMAP-005`  
> **Duration:** 8 Weeks (2 Calendar Months) • Incremental, Practical, Production-Ready  
> **Philosophy:** Learn the Infrastructure from First Principles • Build Authoritative Backend • Connect Resilient Frontends

---

## 📅 High-Level Roadmap Overview

```mermaid
gantt
    title Sofiya Bangles 2-Month Implementation Roadmap
    dateFormat  YYYY-MM-DD
    section Month 1: Foundation & Core Commerce
    W1: Local Dev & Networking Fundamentals    :active, w1, 2026-11-16, 7d
    W2: Docker & Supabase Database Engine      :w2, after w1, 7d
    W3: Identity, Auth & Multi-Tenant Stores   :w3, after w2, 7d
    W4: Catalogue, Variants (Sizes) & Media    :w4, after w3, 7d
    section Month 2: Commerce Engine, Infra & Deploy
    W5: Discovery, Cart & WhatsApp Enquiry     :w5, after w4, 7d
    W6: Atomic Sales & Dual-Layer Inventory    :w6, after w5, 7d
    W7: 30/70 Profit Engine & Verified Reviews :w7, after w6, 7d
    W8: CI/CD, Staging, Production & Scale     :w8, after w7, 7d
```

---

## 🗓️ Month 1: Foundations, Infrastructure & Core Commerce

### 📍 Week 1: Development Environment, Monorepo & Networking Fundamentals
- **Primary Focus:** Setting up the workstation, understanding Linux terminal commands, mastering Git/GitHub branching, configuring `pnpm workspaces`, and learning networking fundamentals (IPs, ports, TCP/UDP, DNS, HTTP/HTTPS, localhost).
- **Deliverables:**
  - Operational root monorepo with `pnpm dev:api`, `pnpm dev:web`, and `pnpm dev:mobile` working concurrently.
  - Initialized Express API server responding with health check on `http://localhost:5000/api/v1/health`.
  - Comprehensive networking mental model documented and validated locally.

### 📍 Week 2: Containerization, Docker & Supabase PostgreSQL Engine
- **Primary Focus:** Understanding Docker, Dockerfiles, multi-stage container builds, Docker Compose, bridge networks, and persistent volumes. Installing and running Supabase PostgreSQL locally.
- **Deliverables:**
  - Functional `docker-compose.yml` orchestrating local database, reverse proxy, and API.
  - Complete PostgreSQL schema migration files run via Supabase CLI.
  - Connection pooling verified with PgBouncer.

### 📍 Week 3: Authentication, Identity & Multi-Tenant Store Onboarding
- **Primary Focus:** Implementing Supabase Auth JWT validation, role-based access control middleware, store registration, and seller store-mapping (`seller_stores`).
- **Deliverables:**
  - Endpoints: `POST /api/v1/auth/login`, `GET /api/v1/auth/me`, `POST /api/v1/admin/stores`, `POST /api/v1/admin/sellers`.
  - Anti-IDOR middleware preventing cross-store data leaks.
  - Automated integration tests for authentication and role boundaries.

### 📍 Week 4: Product Catalogue, Multi-Size Variants & Media CDN
- **Primary Focus:** Building the category taxonomy, parent product catalogue, child variants (sizes 2.4, 2.6, 2.8), wholesale cost concealment, and server-signed Cloudinary uploads.
- **Deliverables:**
  - Endpoints: `GET/POST /api/v1/categories`, `GET/POST /api/v1/seller/products`, `POST /api/v1/media/upload-signature`.
  - Public catalogue API hiding wholesale cost from customers.
  - Web and mobile product management screens wired to API contracts.

---

## 🗓️ Month 2: Commerce Engine, Financials, Staging & Production

### 📍 Week 5: Customer Discovery, Wishlist, Cart & WhatsApp Enquiries
- **Primary Focus:** Enabling public browsing, search/filtering by size, customer wishlist synchronization, multi-store shopping cart grouping, and dynamic WhatsApp deep linking.
- **Deliverables:**
  - Endpoints: `GET /api/v1/products`, `POST /api/v1/me/likes`, `POST /api/v1/me/cart/items`, `POST /api/v1/enquiries`.
  - WhatsApp deep-link generating prefilled messages with dynamic store phone resolution.
  - Responsive web storefront and mobile shopper screens operational.

### 📍 Week 6: Atomic Sales Recording & Dual-Layer Inventory Ledger
- **Primary Focus:** The core commerce transaction. Implementing row-level locks (`SELECT ... FOR UPDATE`), atomic inventory decrements, immutable `inventory_movements` ledger entries, and zero negative stock enforcement.
- **Deliverables:**
  - Endpoints: `POST /api/v1/seller/sales`, `GET /api/v1/seller/inventory`, `POST /api/v1/seller/inventory/adjustments`.
  - Concurrency test proving that 2 simultaneous requests for the last unit safely resolve with 1 success and 1 clean rejection.
  - Seller mobile companion screen for logging completed sales.

### 📍 Week 7: 30/70 Profit Allocation Engine & Verified Customer Reviews
- **Primary Focus:** Distributable profit mathematics ($\text{Revenue} - \text{Cost} - \text{Expenses}$), snapshotted 30% Admin / 70% Seller profit splits, financial dashboards, and verified purchase reviews.
- **Deliverables:**
  - Endpoints: `GET /api/v1/admin/reports/profit`, `GET /api/v1/seller/reports/profit`, `POST /api/v1/reviews`.
  - Full product-level profit report reconciliations.
  - Admin Web profit dashboard and Seller Mobile earnings tracker.

### 📍 Week 8: CI/CD Pipeline, Staging, Production Hardening & Cloud Deploy
- **Primary Focus:** Building the GitHub Actions automation pipeline, provisioning staging and production servers, configuring Nginx reverse proxy with automated Let's Encrypt TLS, database backup schedules, and scalability stress testing.
- **Deliverables:**
  - Production-ready GitHub Actions workflow for lint, test, build, and deploy.
  - Automated daily PostgreSQL backup and point-in-time recovery test.
  - Live staging environment with full end-to-end user journeys validated.
