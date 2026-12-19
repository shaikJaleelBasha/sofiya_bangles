# 🗺️ Module Dependency Map & Build Sequencing

> **Document ID:** `SOFIYA-MAP-004`  
> **Status:** Topological Build Sequence Approved  
> **Rule:** No module can be implemented until all its direct upstream dependencies pass verification.

---

## 🧭 1. Visual Dependency Graph

```mermaid
graph TD
    M01["Module 01: Infra & Monorepo Foundation<br/>(Git, pnpm, Node 22, Express, TS config)"]
    M02["Module 02: PostgreSQL & Supabase Engine<br/>(DDL, Migrations, Connection Pool, RLS)"]
    M03["Module 03: Authentication & Identity<br/>(Supabase Auth, JWT verification, Profiles)"]
    M04["Module 04: Multi-Tenant Stores & Sellers<br/>(Store profiles, seller_stores, RBAC)"]
    M05["Module 05: Category Taxonomy<br/>(Master categories, slugs, hierarchies)"]
    M06["Module 06: Product & Variant Engine<br/>(Products, sizes 2.4/2.6/2.8, SKUs, pricing)"]
    M07["Module 07: Media & CDN Service<br/>(Cloudinary signed URLs, 1:1 image rules)"]
    M08["Module 08: Customer Discovery & Wishlist<br/>(Catalogue browse, search, product_likes)"]
    M09["Module 09: Shopping Cart Engine<br/>(Carts, cart_items, multi-store grouping)"]
    M10["Module 10: WhatsApp Enquiry Engine<br/>(Store phone resolution, prefilled deep-link)"]
    M11["Module 11: Inventory Ledger & Atomic Sales<br/>(Row-locking, balances, movement ledger)"]
    M12["Module 12: 30/70 Profit Allocation Engine<br/>(Distributable profit, snapshot ledger, KPIs)"]
    M13["Module 13: Verified Customer Reviews<br/>(1-5 stars, verified purchase checks)"]
    M14["Module 14: Hardening, CI/CD & Cloud Deploy<br/>(Nginx, Docker, staging, production)"]

    M01 --> M02
    M02 --> M03
    M03 --> M04
    M04 --> M05
    M04 --> M06
    M05 --> M06
    M06 --> M07
    M06 --> M08
    M08 --> M09
    M06 --> M10
    M06 --> M11
    M04 --> M11
    M11 --> M12
    M11 --> M13
    M12 --> M14
    M13 --> M14
```

---

## 📋 2. Comprehensive Module Matrix & Justification

| Sequence | Module Name | Upstream Dependencies | Downstream Consumers | Why It Must Be Built in This Order |
| :---: | :--- | :--- | :--- | :--- |
| **01** | **Infra & Monorepo Foundation** | None | Modules 02 – 14 | You cannot execute code or run tests without a working Node.js runtime, TypeScript compiler, and package symlinks. |
| **02** | **PostgreSQL & Database Engine** | Module 01 | Modules 03 – 14 | All application state resides in PostgreSQL. Tables, constraints, and connection pooling must exist before APIs can write data. |
| **03** | **Authentication & Identity** | Module 01, 02 | Modules 04 – 13 | The API must know **who** is calling before it can authorize what they are permitted to do. |
| **04** | **Multi-Tenant Stores & Sellers** | Module 02, 03 | Modules 05, 06, 10, 11 | Products, sales, and WhatsApp numbers belong to a store. Without store tenants, product ownership is undefined. |
| **05** | **Category Taxonomy** | Module 04 | Module 06, 08 | Jewellery must be categorized (Bangles, Bridal, Earrings) before products can be linked. |
| **06** | **Product & Variant Engine** | Module 04, 05 | Modules 07 – 13 | The core commerce entity. Defines parent products and independent stock-bearing sizes (2.4, 2.6, 2.8). |
| **07** | **Media & CDN Service** | Module 06 | Module 08 | Jewellery is visually driven. Image upload pipelines must link directly to product and variant records. |
| **08** | **Customer Discovery & Wishlist** | Module 06, 07 | Module 09 | Shoppers browse the catalogue, search, and save favourites before assembling an order. |
| **09** | **Shopping Cart Engine** | Module 06, 08 | Module 10 | The shopping cart holds purchase intent across variants and groups items by owning store. |
| **10** | **WhatsApp Enquiry Engine** | Module 04, 06 | Module 11 | Enables the shopper to communicate with the specific store holding the product. |
| **11** | **Inventory Ledger & Atomic Sales**| Module 04, 06 | Module 12, 13 | Converts agreements into recorded sales, atomically deducting stock and writing the movement ledger. |
| **12** | **30/70 Profit Allocation Engine** | Module 11 | Module 14 | Calculates the exact commercial split on completed sales and generates Admin/Seller dashboards. |
| **13** | **Verified Customer Reviews** | Module 06, 11 | Module 14 | Restricts feedback to customers who have actually purchased the item. |
| **14** | **Hardening, CI/CD & Deploy** | Modules 01 – 13 | Live Users | Containerizes, automates testing, and deploys the fully integrated system to staging and production. |

---

## 🚫 3. Critical Architectural Anti-Patterns to Prevent

1. **Never build the UI before the API Contract:** Designing frontend screens without a finalized API schema results in frequent UI rewrites.
2. **Never build Sales before Stock Ledger:** Attempting to record sales before the inventory movement ledger exists results in untraceable inventory drift.
3. **Never calculate Profit without Cost Snapshots:** Basing profit on current catalogue prices breaks historic reports whenever a seller updates their costs.
