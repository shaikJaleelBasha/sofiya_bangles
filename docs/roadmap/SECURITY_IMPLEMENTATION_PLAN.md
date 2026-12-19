# 🔒 Security Implementation Plan & Audit Controls

> **Document ID:** `SOFIYA-SEC-015`  
> **Topic:** Threat Modeling • Anti-IDOR Middleware • RLS Enforcement • Secrets Hygiene • Audit Trail  
> **Standard:** OWASP Top 10 API Security Compliance

---

## 🛡️ 1. Threat Matrix & Defense Strategy

| Vulnerability Threat | Real-World Impact | Engineered Defense |
| :--- | :--- | :--- |
| **Broken Object Level Auth (BOLA / IDOR)** | Seller A accesses Seller B's sales or product margins. | Server-side `verifyStoreAccess` middleware + PostgreSQL Row Level Security (RLS). |
| **Wholesale Cost Leakage** | Customers discover the seller's cost price and profit margins. | `sanitizeProductDto` strips `cost_price` and profit allocations from public APIs. |
| **Negative Stock Race Condition** | Two users purchase the final item at once, causing inventory drift. | `SELECT ... FOR UPDATE` row locks wrap sale confirmation in an atomic database transaction. |
| **Credential Stuffing / Brute Force**| Attackers guess seller passwords via automated scripts. | `express-rate-limit` caps login attempts to 5 per 15 minutes per IP. |
| **SQL Injection** | Malicious input manipulates database queries. | 100% parameterized queries via Prisma / pg client; zero string-concatenated SQL. |

---

## 🏢 2. Multi-Tenant Store Scoping Middleware

```typescript
// apps/api/src/middleware/verifyStoreAccess.ts
import { Request, Response, NextFunction } from 'express';
import { db } from '../config/database';

export async function verifyStoreAccess(req: Request, res: Response, next: NextFunction) {
  const profileId = req.user?.profileId;
  const role = req.user?.role;
  const storeId = req.params.storeId || req.body.store_id || req.query.store_id;

  // Super Admin has global platform clearance
  if (role === 'admin') {
    return next();
  }

  if (!storeId) {
    return res.status(400).json({
      success: false,
      data: null,
      error: { code: 'STORE_REQUIRED', message: 'Target store_id must be specified.' }
    });
  }

  // Verify seller's active membership in seller_stores
  const membership = await db.query(
    `SELECT 1 FROM public.seller_stores ss
     JOIN public.sellers s ON s.id = ss.seller_id
     WHERE s.profile_id = $1 
       AND ss.store_id = $2 
       AND s.status = 'active'`,
    [profileId, storeId]
  );

  if (!membership.rows.length) {
    return res.status(403).json({
      success: false,
      data: null,
      error: { code: 'FORBIDDEN', message: 'Unauthorized store access.' }
    });
  }

  next();
}
```

---

## 📜 3. Immutable Security Audit Trail

Every administrative mutation is recorded into `audit_logs` for compliance:

```sql
INSERT INTO public.audit_logs (
  actor_profile_id, action, entity_type, entity_id, metadata, ip_address, user_agent
) VALUES (
  'user-uuid', 'SELLER_STATUS_CHANGED', 'sellers', 'seller-uuid',
  '{"old_status": "pending", "new_status": "active"}'::jsonb,
  '192.168.1.1'::inet, 'Mozilla/5.0...'
);
```
