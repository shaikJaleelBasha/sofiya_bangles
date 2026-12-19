# 🔍 Phase 1: Comprehensive Project Analysis & Architectural Audit

> **Document ID:** `SOFIYA-ANALYSIS-001`  
> **Status:** Completed Baseline Analysis  
> **Author:** Principal Solution Architect & Technical Mentor  
> **Target Project:** Sofiya Bangles (Omnichannel Multi-Store Commerce Platform)

---

## 1. Executive Summary & Repository Scan

An exhaustive scan of the repository (`sofiya-bangles`) and its accompanying documentation was conducted. The project is conceived as an **omnichannel, multi-store jewellery commerce management platform** connecting a central platform administrator (Super Admin), independent physical jewellery shop operators (Store Owners / Sellers), and retail shoppers (Customers) across responsive Web and Mobile (React Native) applications.

### Current Repository State vs. Target State
- **Current State:** A newly initialized `pnpm` monorepo containing framework scaffolds (`apps/web` on Next.js 15, `apps/mobile` on React Native CLI, `apps/api` with an empty scaffold, and empty shared packages under `packages/*`).
- **Target State:** A production-grade, highly reliable, multi-tenant system with an authoritative Express/TypeScript API, Supabase PostgreSQL with Row Level Security (RLS), atomic stock ledger, automated 30%/70% profit distributions, and a structured WhatsApp customer communication pipeline.

```mermaid
graph TD
    Current["🚧 Current Repository State<br/>Empty Scaffolds, Starters & Planned Folders"]
    Analysis["🔍 Phase 1: Deep Analysis & Architectural Audit<br/>Requirements, Gaps, Dependencies & Invariants"]
    Infra["🛠️ Phase 2 & 3: Infra Learning & Foundations<br/>Networking, Docker, Database, CI/CD"]
    Modules["📦 Phase 4 & 5: Incremental Module Sprints<br/>Step-by-step modular development"]
    Prod["🚀 Production-Grade Deployment<br/>Hardened, Monitored, Scalable Platform"]

    Current --> Analysis --> Infra --> Modules --> Prod
```

---

## 2. Business Requirements & Functional Scope

### 2.1 The Multi-Store Jewellery Problem
Traditional local bangle and jewellery retail relies on fragmented communication (WhatsApp personal statuses, unindexed phone photo galleries) and paper registers. This causes:
1. **Double-selling / overselling** of fast-moving sizes.
2. **Lack of central visibility** for platform administrators over store sales volumes.
3. **Complex, error-prone manual calculations** for wholesale margin cuts and profit sharing.
4. **Friction for shoppers** who cannot easily search for specific bangle sizes (e.g., 2.4, 2.6, 2.8) across multiple local boutiques.

### 2.2 Core Actors and Responsibilities

```mermaid
classDiagram
    class SuperAdmin {
        +Review & activate physical stores
        +Manage seller accounts & global permissions
        +Inspect cross-store inventory & sales velocity
        +Access consolidated 30% platform margin reports
    }
    class StoreOwner_Seller {
        +Manage store-specific categories & products
        +Configure variants (sizes, models, attributes)
        +Maintain physical stock & wholesale cost prices
        +Record confirmed sales & view 70% payable earnings
    }
    class Customer {
        +Browse aggregated multi-store catalogue
        +Filter by size, category, and price
        +Save favourites (Wishlist) & maintain Cart
        +Launch structured WhatsApp enquiries
        +Submit verified-purchase reviews
    }
    SuperAdmin <|-- StoreOwner_Seller : Governs & Audits
    StoreOwner_Seller <|-- Customer : Serves via WhatsApp
```

---

## 3. Technology Stack & Architectural Fit

| Layer | Chosen Technology | Architectural Evaluation | Verdict & Recommendations |
| :--- | :--- | :--- | :--- |
| **Workspace Orchestration** | `pnpm` Workspaces (v12+) | Fast, symlinked node_modules, zero dependency duplication across web, mobile, and API. | **Keep.** Highly suitable for a fullstack monorepo. |
| **Web Frontend** | `Next.js 15` (App Router) + React 19 | Server-Side Rendering (SSR) for public catalogue SEO; fast client components for Admin. | **Keep.** Maintain strict separation between route pages and UI components. |
| **Mobile Frontend** | `React Native` + Expo / RN CLI | Cross-platform (Android/iOS) with native performance and deep-linking capabilities. | **Keep.** Standardize API client calls using a shared contract. |
| **Backend API** | `Node.js` + `Express` + `TypeScript` | Lightweight asynchronous I/O, modular middleware, enterprise TypeScript type safety. | **Keep.** Structure as a **Modular Monolith**; avoid premature microservices. |
| **Database** | `PostgreSQL 15+` (via Supabase) | ACID compliance, row-level locking (`FOR UPDATE`), JSONB variant attributes, and RLS. | **Keep.** Indispensable for financial and inventory consistency. |
| **Media Delivery** | `Cloudinary` / Supabase Storage | On-the-fly image optimization, 1:1 aspect ratio crops, CDN delivery. | **Keep.** Enforce server-side signature generation; never ship secrets to clients. |

---

## 4. Architectural Invariants & Non-Negotiable Rules

The analysis identified four foundational invariants that must govern every line of code written in this repository:

### Invariant 1: Zero-Trust Frontend Execution
```mermaid
sequenceDiagram
    autonumber
    actor Client as Web / Mobile Client
    participant API as Express API Middleware
    participant DB as PostgreSQL Transaction
    Client->>API: Submits Sale Record (client price & stock)
    Note over API: DISCARD CLIENT CALCULATIONS
    API->>DB: Verify seller active & owns store_id
    API->>DB: Lock variant row (SELECT ... FOR UPDATE)
    API->>DB: Recalculate price, margin, and stock server-side
    API->>DB: Commit atomic ledger entry
```
*Frontend clients are pure presentation layers. They may calculate estimated totals for UI feedback, but the server recomputes every single number from verified database rows.*

### Invariant 2: Atomic Dual-Layer Inventory
- Stock is never stored as a single, loosely overwritten number.
- `inventory_balances` provides rapid $O(1)$ reads for customer availability.
- `inventory_movements` provides an immutable, append-only ledger tracking every stock addition, sale, customer return, damage, or audit adjustment.
- Balance decrement and movement ledger insertion must execute within the **same atomic database transaction**.

### Invariant 3: Currency Precision
- JavaScript IEEE 754 floating-point numbers (`0.1 + 0.2 !== 0.3`) must **never** be used for currency arithmetic.
- Database columns strictly use `NUMERIC(12,2)`.
- Application calculations utilize fixed-point or integer cents/paise arithmetic.

### Invariant 4: Distributable Profit Split (30% Admin / 70% Seller)
- The platform agreement distributes **distributable profit**, defined as:
  $$\text{Distributable Profit} = \text{Net Revenue} - (\text{Unit Cost Price Snapshot} \times \text{Quantity}) - \text{Approved Expenses}$$
- Shares are computed as:
  $$\text{Admin Share} = \text{Round}(\text{Distributable Profit} \times 0.30, 2)$$
  $$\text{Seller Share} = \text{Distributable Profit} - \text{Admin Share}$$
  *(The subtraction method guarantees 100% reconciliation without 1-paisa rounding discrepancies).*

---

## 5. Identified Gaps, Contradictions & Technical Risks

Our audit highlighted several critical items in earlier documentation drafts that require explicit architectural resolution:

### ⚠️ Gap 1: Ambiguity of "Actual Price"
- **The Issue:** Early business notes conflated "actual price" between original display MRP and the seller's confidential acquisition cost.
- **Resolution:** Three distinct fields are established:
  1. `list_price`: The benchmark/original MRP shown crossed out to customers.
  2. `cost_price`: The seller's wholesale acquisition cost (confidential; never exposed to shoppers).
  3. `selling_price`: The final price the customer pays after discount.

### ⚠️ Gap 2: WhatsApp Enquiry vs. Confirmed Sale
- **The Issue:** WhatsApp cannot push order confirmations back into the app automatically without enterprise webhooks and approved business verification.
- **Resolution:** Clicking "Buy on WhatsApp" is strictly an **enquiry intent**. It does **not** decrement stock or create an order. The sale is created only when the physical seller opens the Sofiya App and logs the completed sale.

### ⚠️ Gap 3: Store-to-Seller Cardinality
- **The Issue:** Early drafts alternated between 1:1 and 1:N seller-to-store relationships.
- **Resolution:** Schema uses an explicit mapping table `seller_stores`. For the initial release (MVP), the business rule restricts a seller to one primary store (`is_primary = true`), while the relational schema gracefully accommodates future multi-branch expansion without schema migrations.

### ⚠️ Gap 4: Token Color Drift
- **The Issue:** Web recorded primary-500 as `#E8436E`, while mobile drafts mentioned `#E11D48`.
- **Resolution:** Both platforms are strictly standardized on **`#E8436E`** as defined in `docs/design.md`.

---

## 6. Implementation Readiness Conclusion

The business model, data structures, and architectural principles are fully validated.  
**Implementation should proceed incrementally, beginning with local infrastructure, networking fundamentals, and core database setup, before writing application business logic.**
