# 🔒 Sofiya Bangles — Security Architecture & Compliance

> **Threat Model • Multi-Tenant Isolation • Row Level Security (RLS) • Secrets & Audit**  
> *Version 1.0 • 14 November 2026 • Security Blueprint for Platform Integrity*

![Security](https://img.shields.io/badge/Security-Multi--Tenant%20Isolation-E8436E?style=for-the-badge)
![RLS](https://img.shields.io/badge/Database-Row%20Level%20Security-3ECF8E?style=for-the-badge)
![Compliance](https://img.shields.io/badge/Audit-Immutable%20Ledger-2563EB?style=for-the-badge)

---

## 🛡️ 1. Security Philosophy & Threat Model

The Sofiya Bangles platform operates under a **Zero-Trust Security Architecture**:
1. **Never Trust the Client:** Frontend clients (both Web and Mobile) are completely untrusted. They are presentation layers only.
2. **Strict Multi-Tenancy:** A Seller operating Store A must never read, write, or infer data belonging to Store B.
3. **Wholesale Cost Secrecy:** Product acquisition costs (`cost_price`) and profit margins are confidential trade secrets and must never leak to customers or public search engines.
4. **Immutable Financial History:** Completed sales, stock deductions, and profit distributions can never be deleted or updated in place; corrections must take the form of compensating ledger entries.

```mermaid
graph TD
    Client["📱 Untrusted Client (Web / Mobile)"] -->|JWT Bearer Token| Gateway["🚪 Node.js API Gateway"]
    Gateway -->|1. Token Signature Verification| Auth["Verify JWT Identity"]
    Gateway -->|2. Check Store Ownership in DB| RBAC["Verify seller_stores Scope"]
    Gateway -->|3. Strip Private Costs & Margins| Sanitizer["Customer DTO Sanitizer"]
    Gateway -->|4. Authenticated Server Role| DB["🐘 Supabase PostgreSQL (RLS Enforced)"]
```

---

## 👥 2. Role-Based Access Control (RBAC) Matrix

| Resource / Action | Super Admin | Store Owner | Seller (Staff) | Customer | Anonymous Visitor |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Manage Stores (Create/Suspend)** | ✅ Full | ❌ Read Only | ❌ None | ❌ None | ❌ None |
| **Manage Sellers & Permissions** | ✅ Full | ✅ Own Store | ❌ None | ❌ None | ❌ None |
| **View Wholesale Cost Price** | ✅ Full | ✅ Own Store | ❌ Restricted | ❌ **FORBIDDEN** | ❌ **FORBIDDEN** |
| **Create & Edit Products** | ✅ Override | ✅ Own Store | ✅ Permitted | ❌ None | ❌ None |
| **Adjust Physical Stock** | ✅ Platform | ✅ Own Store | ✅ Permitted | ❌ None | ❌ None |
| **Record Confirmed Sale** | ✅ Platform | ✅ Own Store | ✅ Own Store | ❌ None | ❌ None |
| **View 30% / 70% Profit Splits** | ✅ Consolidated| ✅ Own Store | ❌ Restricted | ❌ **FORBIDDEN** | ❌ **FORBIDDEN** |
| **Manage Wishlist & Cart** | ❌ None | ❌ None | ❌ None | ✅ Own Account | ❌ None |
| **Submit Verified Product Review** | ❌ Moderate | ❌ Read Only | ❌ Read Only | ✅ Verified Only| ❌ None |
| **Browse Public Catalogue** | ✅ Full | ✅ Full | ✅ Full | ✅ Full | ✅ Full |

---

## 🏬 3. Multi-Tenant Store Isolation (Anti-IDOR)

Insecure Direct Object Reference (IDOR) attacks occur when an attacker modifies a parameter (e.g. `store_id` or `product_id`) to access another tenant's records.

### Server-Side Mitigation Middleware:
```typescript
// middleware/verifyStoreAccess.ts
export async function verifyStoreAccess(req: Request, res: Response, next: NextFunction) {
  const profileId = req.user?.profileId;
  const targetStoreId = req.params.storeId || req.body.store_id;

  if (req.user?.role === 'admin') {
    return next(); // Super Admin has platform-wide clearance
  }

  // Query database mapping table
  const membership = await db.query(
    `SELECT 1 FROM seller_stores ss
     JOIN sellers s ON s.id = ss.seller_id
     WHERE s.profile_id = $1 AND ss.store_id = $2 AND s.status = 'active'`,
    [profileId, targetStoreId]
  );

  if (!membership.rows.length) {
    return res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'You are not authorized to manage this store.' }
    });
  }

  next();
}
```

---

## 🔒 4. Row Level Security (RLS) Policy Architecture

Supabase PostgreSQL enforces data privacy directly at the database engine level. Even if an API query is improperly formatted, PostgreSQL blocks unauthorized access.

### 4.1 Catalogue Data Cleansing Rule
Customer queries must never see `cost_price`:
```sql
-- Secure View for Public Catalogue Exposure
CREATE OR REPLACE VIEW public.customer_product_catalogue AS
SELECT 
  p.id AS product_id,
  p.store_id,
  p.name AS product_name,
  p.description,
  pv.id AS variant_id,
  pv.variant_name,
  pv.sku,
  pv.attributes,
  pv.list_price,
  pv.discount_percent,
  pv.selling_price, -- Customer price only
  ib.quantity_on_hand > 0 AS in_stock
FROM public.products p
JOIN public.product_variants pv ON pv.product_id = p.id
JOIN public.inventory_balances ib ON ib.variant_id = pv.id
WHERE p.status = 'active' AND pv.is_active = true;
```

---

## 🔑 5. Secrets Management & Operational Security

> [!CAUTION]
> **Zero Secrets in Bundles:**  
> Never include `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, or `CLOUDINARY_API_SECRET` in Next.js public client variables (`NEXT_PUBLIC_...`) or React Native Expo configs.

### Rules of Engagement:
1. **Server-Side Upload Signatures:** Clients do not upload images using master Cloudinary credentials. Instead, the backend generates a short-lived cryptographic upload signature for authorized sellers.
2. **Rate Limiting:** Public endpoints (`/auth/login`, `/enquiries`, `/products`) are rate-limited using `express-rate-limit` to prevent brute-force attacks and DDoS scraping.
3. **Database Audit Logging:** Sensitive mutations (seller status changes, stock write-offs, profit reversals) log an immutable entry into `audit_logs` capturing:
   - `actor_profile_id`
   - `action` (e.g. `SELLER_DEACTIVATED`, `STOCK_ADJUSTMENT`)
   - `ip_address` & `user_agent`
   - `metadata` (JSON snapshot of changes)
   - `timestamp`
