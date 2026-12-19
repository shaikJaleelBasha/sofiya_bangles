# ⚖️ Architecture Decision Records (ADRs)

> **Document ID:** `SOFIYA-ADR-003`  
> **Status:** Active & Binding  
> **Standards:** Michael Nygard ADR Format (Context, Decision, Consequences, Alternatives)

---

## 📑 ADR Index

1. [ADR-001: Monorepo with pnpm Workspaces](#adr-001-monorepo-with-pnpm-workspaces)
2. [ADR-002: Modular Monolith Architecture vs. Microservices](#adr-002-modular-monolith-architecture-vs-microservices)
3. [ADR-003: Supabase PostgreSQL as Primary System of Record with RLS](#adr-003-supabase-postgresql-as-primary-system-of-record-with-rls)
4. [ADR-004: Explicit Parent-Child Variant Modeling for Bangle Sizes](#adr-004-explicit-parent-child-variant-modeling-for-bangle-sizes)
5. [ADR-005: Dual-Layer Inventory Architecture (Balance Snapshot + Movement Ledger)](#adr-005-dual-layer-inventory-architecture)
6. [ADR-006: Atomic Database Transactions with Row Locks (`FOR UPDATE`) for Sales](#adr-006-atomic-database-transactions-with-row-locks)
7. [ADR-007: Distributable Profit Split Model (30% Admin / 70% Seller)](#adr-007-distributable-profit-split-model)
8. [ADR-008: External WhatsApp Deep-Link Protocol vs. Automated Bot Gateway](#adr-008-external-whatsapp-deep-link-protocol)
9. [ADR-009: Server-Signed Direct CDN Uploads vs. Backend File Streaming](#adr-009-server-signed-direct-cdn-uploads)
10. [ADR-010: Standardized JSON Response Envelope](#adr-010-standardized-json-response-envelope)

---

### ADR-001: Monorepo with pnpm Workspaces
- **Status:** Accepted
- **Context:** The application spans three deployment targets: Web (Next.js), Mobile (React Native), and API (Node.js/Express), plus shared schemas and types. Managing three separate git repositories causes version drift and repetitive boilerplate.
- **Decision:** Use a single Git monorepo governed by `pnpm workspaces`.
- **Consequences:**
  - *Positive:* Atomic fullstack pull requests; instant TypeScript type sharing across packages; deterministic pnpm symlinks.
  - *Negative:* Monorepo CI pipelines must use filter flags (`--filter web`, `--filter api`).
- **Alternatives Considered:** Turborepo with Yarn (discarded due to heavier memory overhead and slower install times on Windows).

---

### ADR-002: Modular Monolith Architecture vs. Microservices
- **Status:** Accepted
- **Context:** Microservice architectures introduce network latency, distributed transaction complexity (Sagas/2PC), and high DevOps overhead unsuitable for an early-stage multi-store marketplace.
- **Decision:** Build the backend as a single deployable **Modular Monolith** in Node.js/Express with strict internal module boundaries (`catalogue`, `inventory`, `sales`, `profit`).
- **Consequences:**
  - *Positive:* Simple local deployment; zero distributed transaction failures; shared database transactions.
  - *Negative:* All modules share the same runtime process initially.
- **Alternatives Considered:** Independent microservices for Auth, Inventory, and Billing (rejected as premature optimization).

---

### ADR-003: Supabase PostgreSQL as Primary System of Record with RLS
- **Status:** Accepted
- **Context:** The platform requires relational constraints, transactional ACID guarantees, and strict multi-tenant isolation.
- **Decision:** Use Supabase PostgreSQL with Row Level Security (RLS) enabled on all exposed tables.
- **Consequences:**
  - *Positive:* Military-grade data privacy at the database engine level; built-in auth integration; automatic connection pooling via PgBouncer.
  - *Negative:* Complex RLS policies require rigorous unit testing to avoid performance overhead.
- **Alternatives Considered:** MongoDB (rejected due to lack of native ACID transaction guarantees for stock/sales).

---

### ADR-004: Explicit Parent-Child Variant Modeling for Bangle Sizes
- **Status:** Accepted
- **Context:** Jewellery bangles differ fundamentally by physical size (2.4, 2.6, 2.8 inner diameter) and color, while sharing the same name, description, and marketing photos.
- **Decision:** Separate `products` (catalogue parent) from `product_variants` (the purchasable, stock-bearing unit with its own unique SKU, price, and stock).
- **Consequences:**
  - *Positive:* Accurately reflects jewellery retail; independent stock counters per size; zero ambiguity in WhatsApp enquiries.
  - *Negative:* Requires two-table joins for catalogue listings.

---

### ADR-005: Dual-Layer Inventory Architecture
- **Status:** Accepted
- **Context:** E-commerce systems that only store a single `stock_count` integer suffer from untraceable shrinkage, unexplained balance changes, and audit failures.
- **Decision:** Implement a dual-layer inventory system:
  1. `inventory_balances`: Fast $O(1)$ read-optimized current count.
  2. `inventory_movements`: Immutable, append-only ledger recording every stock delta (`opening`, `purchase`, `sale`, `return`, `adjustment`).
- **Consequences:**
  - *Positive:* 100% auditability; easy reconciliation of discrepancies; regulatory compliance.
  - *Negative:* Every stock change requires two database operations (enforced via transaction).

---

### ADR-006: Atomic Database Transactions with Row Locks
- **Status:** Accepted
- **Context:** High-concurrency sales (e.g. during bridal season sales) can lead to two customers buying the final bangle set simultaneously.
- **Decision:** Wrap sale recording in an atomic PostgreSQL transaction using `SELECT ... FOR UPDATE` row locking on the target variant's stock balance.
- **Consequences:**
  - *Positive:* **Zero overselling**. The second concurrent request is safely blocked until the first finishes, then cleanly rejected.
  - *Negative:* Slightly longer lock duration during high concurrency (mitigated by keeping transactions extremely concise).

---

### ADR-007: Distributable Profit Split Model (30% Admin / 70% Seller)
- **Status:** Accepted
- **Context:** Profit sharing agreements must be mathematically unambiguous and legally auditable. Splitting gross sales revenue would bankrupt sellers whose inventory acquisition costs are high.
- **Decision:** The 30% Admin / 70% Seller split applies strictly to **Distributable Profit** ($\text{Net Revenue} - \text{Product Acquisition Cost} - \text{Approved Deductions}$). Shares are snapshotted in `profit_allocations` at the moment of sale.
- **Consequences:**
  - *Positive:* Fair commercial partnership; historical reports remain valid even if catalogue prices change later.
  - *Negative:* Requires sellers to maintain accurate `cost_price` records.

---

### ADR-008: External WhatsApp Deep-Link Protocol
- **Status:** Accepted
- **Context:** Integrating Meta's Cloud WhatsApp API requires business registration, per-conversation utility costs, and complex chatbot infrastructure.
- **Decision:** Use official URL deep-links (`whatsapp://send?phone=...&text=...` / `https://wa.me/...`) with server-resolved store phone numbers and prefilled structured text.
- **Consequences:**
  - *Positive:* Zero API costs; works instantly on any smartphone; retains the personal human touch local jewellery buyers expect.
  - *Negative:* Opening WhatsApp does not prove a sale happened; sellers must manually confirm and record completed sales in the app.

---

### ADR-009: Server-Signed Direct CDN Uploads
- **Status:** Accepted
- **Context:** Streaming large high-resolution jewellery images through the Express API server ties up Node.js worker threads and wastes server bandwidth.
- **Decision:** The API issues short-lived cryptographic upload signatures. The web/mobile client uploads photos directly to Cloudinary / Supabase Storage, then sends the resulting secure URL back to the API.
- **Consequences:**
  - *Positive:* Zero server CPU/bandwidth wasted on image transcoding; snappy client upload speeds.
  - *Negative:* Requires client-side upload handling logic.

---

### ADR-010: Standardized JSON Response Envelope
- **Status:** Accepted
- **Context:** Inconsistent API responses cause frontend crashes and repetitive error handling.
- **Decision:** All API responses adhere to a uniform structure: `{ success: boolean, data: any | null, meta?: object, error: { code, message, details? } | null }`.
- **Consequences:**
  - *Positive:* Predictable frontend error boundaries; automatic TypeScript contract generation.
  - *Negative:* Minimal JSON payload overhead.
