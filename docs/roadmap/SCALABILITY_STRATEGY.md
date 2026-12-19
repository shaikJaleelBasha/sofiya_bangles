# 📈 Scalability Strategy & Performance Optimization

> **Document ID:** `SOFIYA-SCALE-016`  
> **Topic:** Evolutionary Scaling • Caching Topologies • Database Indexing • Concurrency  
> **Target Scale:** 10,000+ Concurrent Shoppers • 500+ Active Stores • Under 500ms p95 Latency

---

## 🧭 1. Evolutionary Scaling Roadmap

We avoid premature distributed complexity by scaling in **three measured, metric-driven tiers**:

```mermaid
flowchart TD
    Tier1["Tier 1: Single Instance Modular Monolith (Day 1)<br/>- 1x Node.js Container (2 CPU / 4GB RAM)<br/>- Managed Supabase PostgreSQL with PgBouncer<br/>- Capacity: 1,000 Concurrent Users"]
    Tier2["Tier 2: Stateless Horizontal Scale-Out (Month 3)<br/>- 2-4x Node.js Containers behind Nginx Load Balancer<br/>- Redis In-Memory Cache for hot product catalogues<br/>- Capacity: 10,000 Concurrent Users"]
    Tier3["Tier 3: Distributed Cloud Architecture (Year 1)<br/>- Auto-scaling container cluster (AWS ECS / GCP Cloud Run)<br/>- Read-Replicas for analytics & reporting queries<br/>- Cloudflare Edge Caching for static assets<br/>- Capacity: 100,000+ Concurrent Users"]

    Tier1 --> Tier2 --> Tier3
```

---

## ⚡ 2. Caching Strategy with Redis

Read requests to public product catalogues vastly outnumber write requests (sales/stock updates) by a 100:1 ratio.

```mermaid
flowchart LR
    Shopper["Shopper App"] --> API["Express API"]
    API --> CheckCache{"Redis Cache Hit?<br/>key: 'products:store:101'"}
    CheckCache -- "Hit (5ms)" --> Return["Return Cached JSON"]
    CheckCache -- "Miss" --> DB["PostgreSQL Database (80ms)"]
    DB --> SetCache["Store in Redis (TTL: 15 mins)"]
    SetCache --> Return
```

### Cache Invalidation Rule:
Whenever a seller updates a product's price, discount, or deactivates a variant, the API **immediately invalidates the cached key**:
```typescript
// On product update:
await redis.del(`products:store:${storeId}`);
await redis.del(`product:${productId}`);
```

---

## 🔍 3. Database Indexing & Query Optimization

1. **Composite Index for Catalogue Filtering:**
   ```sql
   CREATE INDEX idx_products_store_status_time 
   ON public.products(store_id, status, created_at DESC);
   ```
2. **Partial Index for Fast Default Variant Resolution:**
   ```sql
   CREATE UNIQUE INDEX idx_default_variant 
   ON public.product_variants(product_id) 
   WHERE is_default = true;
   ```
3. **Full-Text GIN Index for Instant Search:**
   ```sql
   CREATE INDEX idx_products_search 
   ON public.products USING gin(to_tsvector('english', name || ' ' || coalesce(description, '')));
   ```
4. **Never Use `SELECT *` in Production:**  
   Always project explicit columns to minimize network bandwidth between database and backend.
