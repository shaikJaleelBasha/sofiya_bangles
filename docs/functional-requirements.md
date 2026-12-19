# 📋 Sofiya Bangles — Functional Requirements Specification (FRS / FRD)

> **User Actions • System Responses • Business Rules • Acceptance Criteria**  
> *Version 1.0 • 14 November 2026 • Traceable Requirements Baseline*

![Scope](https://img.shields.io/badge/Document-Functional%20Requirements%20(FRS)-E8436E?style=for-the-badge)
![Status](https://img.shields.io/badge/Status-Approved%20Baseline-success?style=for-the-badge)
![Traceability](https://img.shields.io/badge/Traceability-BRD%20%26%20TRD%20Aligned-2563EB?style=for-the-badge)

---

## 🧭 1. Document Purpose & Conventions

This specification defines the observable functional behavior of the Sofiya Bangles platform across Web and Mobile.  
Each requirement carries a unique alphanumeric ID and an RFC 2119 priority:
- **`[MUST]`**: Mandatory for initial product release. The system cannot go live without it.
- **`[SHOULD]`**: High priority; expected in release unless explicitly deferred by business sign-off.
- **`[COULD]`**: Nice-to-have enhancement; scheduled post-core validation.

---

## 🔐 2. Authentication & Account Management

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-AUTH-001** | Active user sign-in | Authenticated session established via Supabase Auth / JWT. Invalid credentials display generic safe error. | `MUST` |
| **FR-AUTH-002** | Secure sign-out | Token invalidated/cleared; client state purged; protected routes immediately blocked. | `MUST` |
| **FR-AUTH-003** | Server-side role resolution | Roles (`admin`, `seller`, `customer`) and account status loaded from trusted database tables, never from client tokens. | `MUST` |
| **FR-AUTH-004** | Block suspended accounts | Accounts with status `suspended` or `deleted` receive `403 Forbidden` on all protected APIs. | `MUST` |
| **FR-AUTH-005** | Account recovery | Secure password reset workflow via email/magic link without disclosing account existence. | `SHOULD` |
| **FR-AUTH-006** | Customer registration | New customers register and default to `customer` role with zero administrative or seller privileges. | `MUST` |
| **FR-AUTH-007** | Account deactivation retention | Deactivating an account preserves all past products, sales, stock logs, and profit allocations intact for audit. | `MUST` |

---

## 🏬 3. Store & Seller Administration

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-SELL-001** | Admin invites / creates Seller | Super Admin creates seller profile in `pending` status linked to a specific identity. | `MUST` |
| **FR-SELL-002** | Seller directory for Admin | Super Admin browses seller list with search, status filters, and assigned store metadata. | `MUST` |
| **FR-SELL-003** | View Seller details | Admin inspects seller profile, linked store, active listings, and lifetime sales KPI. | `MUST` |
| **FR-SELL-004** | Activate Seller | Authorized Admin toggles status to `active`; triggers an audit log entry. | `MUST` |
| **FR-SELL-005** | Suspend / Deactivate Seller | Admin suspends seller; seller immediately loses write access to catalogue and sales. | `MUST` |
| **FR-SELL-006** | Associate Seller with Store | Admin links seller to store in `seller_stores` table; defines tenant boundary. | `MUST` |
| **FR-STORE-001**| Store profile structure | Captures store name, unique code, registered address, and official WhatsApp contact phone number. | `MUST` |
| **FR-STORE-002**| Admin creates & edits Store | Super Admin configures physical store location, codes, and operational status. | `MUST` |
| **FR-STORE-003**| Seller updates Store info | Store Admin updates permitted fields (e.g. bio, hours) without altering store ID or ownership. | `SHOULD` |
| **FR-STORE-004**| Dynamic WhatsApp resolution | System resolves store WhatsApp phone from database at enquiry runtime; prevents hardcoded leaks. | `MUST` |

---

## 🗂️ 4. Category Management

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-CAT-001** | View categories | Seller views categories permitted for their store; customers view public active categories. | `MUST` |
| **FR-CAT-002** | Create category | Seller creates category with name, URL slug, and optional description. | `MUST` |
| **FR-CAT-003** | Edit category | Seller edits category name/slug; changes cascade to product filters. | `MUST` |
| **FR-CAT-004** | Deactivate category | Inactive categories hide from catalogue navigation but preserve historical product links. | `MUST` |
| **FR-CAT-005** | Prevent unsafe deletion | Deletion blocked if active products reference the category; forces reassignment or deactivation. | `MUST` |
| **FR-CAT-006** | Uniqueness validation | Case-insensitive duplicate category names within the same store/global scope are rejected. | `SHOULD` |

---

## 💍 5. Product & Variant Management

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-PROD-001** | Create product listing | Seller creates product under authorized store and category; verified by backend middleware. | `MUST` |
| **FR-PROD-002** | Title & description validation | Name (3-120 chars) and sanitized description stored with XSS filtering. | `MUST` |
| **FR-PROD-003** | Product photography upload | Accepts valid image formats (JPEG, PNG, WebP) up to 5MB; uploads via Cloudinary / Supabase Storage. | `MUST` |
| **FR-PROD-004** | Variant / Model support | Distinct sizes (2.4, 2.6, 2.8) or colors receive separate SKUs, independent prices, and stock balances. | `MUST` |
| **FR-PROD-005** | Default variant fallback | Products without selectable options automatically receive one default variant (`is_default = true`). | `MUST` |
| **FR-PROD-006** | SKU uniqueness validation | System rejects duplicate SKUs within store/platform scope. | `MUST` |
| **FR-PROD-007** | Ownership-checked edit | Backend verifies product belongs to seller's active store before committing updates. | `MUST` |
| **FR-PROD-008** | Status toggles | Seller switches status (`draft`, `active`, `inactive`, `archived`); inactive hidden from customers. | `MUST` |
| **FR-PROD-009** | Cross-store Admin oversight | Super Admin filters products by store, seller, status, and SKU across the entire platform. | `MUST` |
| **FR-PROD-010** | Public product details | Customer views images, description, available variants, price, reviews, and store info. | `MUST` |
| **FR-PROD-011** | Wholesale cost concealment | `cost_price` and profit data are **strictly stripped** from customer API responses. | `MUST` |
| **FR-PROD-012** | Snapshot preservation | Editing current product prices does **not** modify past sale line snapshots or historic profit reports. | `MUST` |

---

## 🏷️ 6. Pricing & Discounts

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-PRICE-001**| Benchmark list price | Seller enters `list_price` (non-negative numeric). Represents original display price. | `MUST` |
| **FR-PRICE-002**| Acquisition cost price | Seller enters `cost_price` (confidential wholesale cost). Stored in `product_variants`. | `MUST` |
| **FR-PRICE-003**| Discount percentage | Seller enters discount (0% to 100%). | `MUST` |
| **FR-PRICE-004**| Server-calculated selling price| Backend calculates: $\text{selling\_price} = \text{list\_price} \times (1 - \text{discount\_percent}/100)$. | `MUST` |
| **FR-PRICE-005**| Client price validation | Backend rejects client-supplied selling prices that diverge from server calculations. | `MUST` |
| **FR-PRICE-006**| Sale-time price freeze | At the moment of sale, unit selling price, discount, and unit cost are permanently snapshotted. | `MUST` |

---

## 🔍 7. Catalogue, Search & Discovery

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-CATLG-001**| Public category browsing | Public catalogue shows active categories containing at least one published active product. | `MUST` |
| **FR-CATLG-002**| Multi-store catalogue | Customers browse listings across all active participating stores. | `MUST` |
| **FR-CATLG-003**| Rich detail page | Shows 1:1 image carousel, description, size chips, stock indicator, price, and WhatsApp CTA. | `MUST` |
| **FR-CATLG-004**| Search by text | Search by product name, category, or SKU using database full-text / trigram indexing. | `SHOULD` |
| **FR-CATLG-005**| Faceted filtering | Filters by category, store, bangle size (2.4, 2.6, 2.8), and price range. | `SHOULD` |
| **FR-CATLG-006**| Sorting options | Sort by: Newest Arrivals, Price: Low to High, Price: High to Low. | `COULD` |
| **FR-CATLG-007**| Server-side pagination | Catalogue API returns paginated sets (e.g. 20 items per page) with `page`, `pageSize`, and `total`. | `MUST` |

---

## ❤️ 8. Likes & Shopping Cart

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-LIKE-001** | Add to favourites | Authenticated customer likes a product; creates unique `(customer_id, product_id)` record. | `MUST` |
| **FR-LIKE-002** | Remove from favourites | Customer unlikes product; deletes like record. | `MUST` |
| **FR-LIKE-003** | Favourites view | Customer views synced wishlist across web and mobile. | `MUST` |
| **FR-LIKE-004** | Zero inventory impact | Liking or unliking an item has **zero effect** on stock balances. | `MUST` |
| **FR-CART-001** | Add to cart | Customer adds specific variant and quantity to personal cart. | `MUST` |
| **FR-CART-002** | Update cart quantity | Customer adjusts quantity; validated against current stock availability. | `MUST` |
| **FR-CART-003** | Remove cart item | Customer removes variant line from cart. | `MUST` |
| **FR-CART-004** | Zero stock deduction | Adding to cart does **not** hold or decrease inventory. | `MUST` |
| **FR-CART-005** | Multi-store grouping | If cart contains items from multiple stores, items are visually grouped by store. | `SHOULD` |

---

## ⭐ 9. Product Reviews & Ratings

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-REV-001** | Display reviews | Product page displays star ratings, verified purchase tags, text, and submission date. | `MUST` |
| **FR-REV-002** | Rating validation | Customer rates product on a 1 to 5 integer scale. | `MUST` |
| **FR-REV-003** | Review text | Optional review commentary validated for length (max 1,000 chars) and profanity. | `MUST` |
| **FR-REV-004** | Verified purchase gate | Reviews restricted to customers who completed a recorded purchase of that product. | `MUST` |
| **FR-REV-005** | Seller visibility | Seller views reviews for their store's products; cannot alter customer ratings. | `MUST` |
| **FR-REV-006** | Admin moderation | Super Admin can hide or reject reviews flagged for abuse. | `SHOULD` |

---

## 💬 10. WhatsApp Enquiry Workflow

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-WA-001** | WhatsApp CTA button | Product detail page renders "Buy Through WhatsApp" CTA when product is active. | `MUST` |
| **FR-WA-002** | Database phone lookup | System fetches WhatsApp phone number of the product's owning store from database. | `MUST` |
| **FR-WA-003** | Structured prefilled message | Prepares URL-encoded text with product title, SKU, variant size, quantity, price, and store name. | `MUST` |
| **FR-WA-004** | Safe deep-linking | Launches `whatsapp://send?phone=...&text=...` or `https://wa.me/...` cross-platform. | `MUST` |
| **FR-WA-005** | Non-commitment disclaimer | UI informs customer that tapping WhatsApp opens an external chat and is not an instant purchase. | `MUST` |
| **FR-WA-006** | Enquiry intent analytics | API logs intent record in `whatsapp_enquiries` for conversion funnel tracking. | `SHOULD` |

---

## 📦 11. Inventory Management

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-INV-001** | Live stock visibility | Seller checks current available stock per variant in real time. | `MUST` |
| **FR-INV-002** | Record stock intake | Seller logs stock receipts (`opening` or `purchase`); positive quantity increases balance. | `MUST` |
| **FR-INV-003** | Stock movement ledger | Every balance change creates an immutable `inventory_movements` record with reason and actor. | `MUST` |
| **FR-INV-004** | Atomic sale deduction | Confirming a sale immediately decrements `inventory_balances` in the same transaction. | `MUST` |
| **FR-INV-005** | Prohibit negative stock | Check constraint `quantity_on_hand >= 0` rejects any sale exceeding stock. | `MUST` |
| **FR-INV-006** | Stock adjustments | Damaged or lost items logged via authorized `adjustment` movement type. | `MUST` |
| **FR-INV-007** | Admin cross-store audit | Super Admin inspects stock levels and movement audit logs across all stores. | `MUST` |

---

## 💵 12. Sales & Profit Allocation

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-SALE-001**| Record confirmed sale | Seller records completed sale with variant SKU, quantity, customer note, and price. | `MUST` |
| **FR-SALE-002**| Stock check before write | Backend locks inventory row (`FOR UPDATE`) and aborts if available stock is insufficient. | `MUST` |
| **FR-SALE-003**| Single transaction | Sale header, sale line items, inventory movement, and profit shares committed atomically. | `MUST` |
| **FR-PROFIT-001**| Distributable profit formula | $\text{Distributable Profit} = \text{Net Revenue} - \text{Unit Cost Snapshot} \times \text{Qty}$. | `MUST` |
| **FR-PROFIT-002**| 30% Admin allocation | 30% of distributable profit allocated to Super Admin ledger row. | `MUST` |
| **FR-PROFIT-003**| 70% Seller allocation | 70% of distributable profit allocated to Seller ledger row. | `MUST` |
| **FR-PROFIT-004**| Admin profit report | Super Admin views consolidated revenue, cost, profit, and 30% platform margin across all stores. | `MUST` |
| **FR-PROFIT-005**| Seller earnings report | Seller views their store sales, gross margin, and 70% payable earnings. | `MUST` |
| **FR-PROFIT-006**| Product profit detail | Full breakdown per product: units stocked, units sold, units remaining, gross profit, and split. | `MUST` |
| **FR-SALE-008**| Returns & reversals | Returns create compensating negative financial adjustments; never delete past sales rows. | `SHOULD` |

---

## 🔒 13. Security, Audit & Cross-Platform

| ID | Functional Requirement | Acceptance Criteria / Expected System Response | Priority |
| :--- | :--- | :--- | :---: |
| **FR-SEC-001** | Tenant isolation | Backend strictly enforces that sellers can query only their own store records. | `MUST` |
| **FR-SEC-002** | Row Level Security (RLS)| Supabase PostgreSQL RLS enabled on all exposed tables. | `MUST` |
| **FR-SEC-003** | Secrets concealment | Service-role keys and database passwords never bundled in Web or Mobile apps. | `MUST` |
| **FR-AUD-001** | Administrative audit | Changes to seller status, store profiles, and permissions logged with actor and timestamp. | `MUST` |
| **FR-XPLAT-001**| Shared API backend | Web and Mobile clients consume identical REST API contracts and business logic. | `MUST` |
| **FR-XPLAT-002**| Responsive web layouts | Web admin renders smoothly on desktop, tablet, and mobile viewport widths. | `MUST` |
| **FR-XPLAT-003**| Mobile touch targets | Mobile buttons and interactive chips maintain at least 44 × 44 pt tap targets. | `MUST` |
