# 🗄️ Sofiya Bangles — Database Design Document (DBDD)

> **Logical Data Model • Supabase PostgreSQL Schema • Constraints • RLS • Transactions**  
> *Version 1.0 • 14 November 2026 • Authoritative Data Architecture Reference*

![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL%2015+-336791?style=for-the-badge&logo=postgresql&logoColor=white)
![Supabase](https://img.shields.io/badge/Platform-Supabase%20Postgres-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)
![Security](https://img.shields.io/badge/Security-Row%20Level%20Security%20(RLS)-2563EB?style=for-the-badge)
![Integrity](https://img.shields.io/badge/Integrity-ACID%20Transactions-E8436E?style=for-the-badge)

---

## 🎯 1. Purpose & Core Design Invariants

This document establishes the relational database schema implemented in **Supabase PostgreSQL**. It guarantees data isolation, concurrency safety, audit compliance, and accounting integrity.

### 🛡️ Non-Negotiable Database Rules
1. **Explicit Store Ownership:** Every product, variant, stock balance, sale, and WhatsApp enquiry references an owning `store_id`.
2. **Product vs Variant Separation:** Catalogue items (`products`) are distinct from sellable units (`product_variants`). Variants hold their own SKU, attributes (size/colour), cost price, selling price, and stock balance.
3. **No Float for Currency:** All prices, discounts, costs, totals, and profit shares use **`NUMERIC(12,2)`** to avoid rounding errors.
4. **Dual-Layer Inventory:** Current stock is quickly read from `inventory_balances`, while every addition, sale, return, or damage is permanently tracked in the immutable `inventory_movements` ledger.
5. **Zero Negative Stock:** Enforced by PostgreSQL constraint `CHECK (quantity_on_hand >= 0)` and row-level locking (`SELECT ... FOR UPDATE`).
6. **Historical Sale Freeze:** When a sale is confirmed, `unit_selling_price` and `unit_cost_snapshot` are saved on `sale_items`. Subsequent changes to catalogue prices will **never** alter past financial history.

---

## 🗺️ 2. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    PROFILES ||--|| AUTH_USERS : "extends"
    PROFILES ||--o| SELLERS : "seller profile"
    PROFILES ||--o| CUSTOMERS : "customer profile"
    SELLERS ||--|{ SELLER_STORES : "operates"
    STORES ||--|{ SELLER_STORES : "assigned to"
    STORES ||--|{ PRODUCTS : "owns"
    PRODUCTS }|--|{ CATEGORIES : "tagged in"
    PRODUCTS ||--|{ PRODUCT_VARIANTS : "has variants"
    PRODUCTS ||--|{ PRODUCT_IMAGES : "has media"
    PRODUCT_VARIANTS ||--|| INVENTORY_BALANCES : "maintains"
    PRODUCT_VARIANTS ||--|{ INVENTORY_MOVEMENTS : "logs movements"
    CUSTOMERS ||--|{ PRODUCT_LIKES : "favourites"
    CUSTOMERS ||--|{ CARTS : "owns"
    CARTS ||--|{ CART_ITEMS : "contains"
    CUSTOMERS ||--|{ REVIEWS : "submits"
    STORES ||--|{ SALES : "fulfills"
    SALES ||--|{ SALE_ITEMS : "contains"
    SALE_ITEMS ||--|{ PROFIT_ALLOCATIONS : "generates split"
    SALES ||--|{ PAYMENTS : "paid via"
    SALES ||--|{ SALE_STATUS_HISTORY : "tracks state"
```

---

## 📋 3. Table Catalogue & Schema Definition

### 3.1 Identity, Profiles & Multi-Tenant Stores

| Table Name | Primary Key | Key Foreign Keys | Purpose & Business Rules |
| :--- | :--- | :--- | :--- |
| **`profiles`** | `id` (UUID) | `id -> auth.users.id` | Application profile extending Supabase auth identity. Stores `full_name`, `phone`, and `status`. |
| **`user_roles`** | Composite | `user_id -> profiles.id` | Explicit role assignments: `admin`, `seller`, `customer`. |
| **`sellers`** | `id` (UUID) | `profile_id -> profiles.id` | Seller business profile with unique `seller_code`. |
| **`stores`** | `id` (UUID) | `created_by -> profiles.id` | Physical store records with official `whatsapp_phone` and `store_code`. |
| **`seller_stores`** | Composite | `seller_id`, `store_id` | **Multi-tenant mapping table**. Determines which store(s) a seller can access. |

### 3.2 Catalogue, Variants & Media

| Table Name | Primary Key | Key Foreign Keys | Purpose & Business Rules |
| :--- | :--- | :--- | :--- |
| **`categories`** | `id` (UUID) | `parent_id -> categories.id` | Master taxonomy (Bangles, Earrings, etc.) with URL slugs. |
| **`products`** | `id` (UUID) | `store_id -> stores.id` | Parent catalogue listing. Stores title, description, and listing `status`. |
| **`product_categories`**| Composite | `product_id`, `category_id` | Associative table linking products to one or more categories. |
| **`product_variants`**| `id` (UUID) | `product_id -> products.id` | Sellable SKU/size. Stores `list_price`, confidential `cost_price`, `selling_price`, and JSONB attributes. |
| **`product_images`** | `id` (UUID) | `product_id`, `variant_id` | Image media URLs (Cloudinary/Supabase) with sort order and primary flag. |

### 3.3 Inventory Engine

| Table Name | Primary Key | Key Foreign Keys | Purpose & Business Rules |
| :--- | :--- | :--- | :--- |
| **`inventory_balances`**| `variant_id` | `variant_id -> product_variants.id` | Real-time stock counter. `quantity_on_hand` constrained to $\ge 0$. |
| **`inventory_movements`**| `id` (UUID) | `variant_id -> product_variants.id` | **Append-only audit ledger**. Tracks `quantity_delta` for `opening`, `purchase`, `sale`, `return`, `adjustment`. |

### 3.4 Customer Activity: Favourites, Cart & Reviews

| Table Name | Primary Key | Key Foreign Keys | Purpose & Business Rules |
| :--- | :--- | :--- | :--- |
| **`customers`** | `id` (UUID) | `profile_id -> profiles.id` | Customer entity profile. |
| **`product_likes`** | Composite | `customer_id`, `product_id` | Unique wishlist relationship. Zero impact on stock. |
| **`carts`** | `id` (UUID) | `customer_id -> customers.id` | Active shopping cart container. |
| **`cart_items`** | `id` (UUID) | `cart_id`, `variant_id` | Individual variant items in customer cart. |
| **`reviews`** | `id` (UUID) | `customer_id`, `product_id` | Star ratings (1–5) and customer feedback. Tied to verified purchase. |
| **`whatsapp_enquiries`**| `id` (UUID)| `store_id`, `variant_id` | Tracks intent when customer launches WhatsApp with prefilled message. |

### 3.5 Sales, Transactions & Profit Allocations

| Table Name | Primary Key | Key Foreign Keys | Purpose & Business Rules |
| :--- | :--- | :--- | :--- |
| **`sales`** | `id` (UUID) | `store_id -> stores.id` | Official transaction header with `sale_number`, totals, and status. |
| **`sale_items`** | `id` (UUID) | `sale_id`, `variant_id` | Sold line items. Freezes `unit_selling_price` and `unit_cost_snapshot`. |
| **`payments`** | `id` (UUID) | `sale_id -> sales.id` | Payment method (`cash`, `upi`, `card`, `bank_transfer`) and status. |
| **`profit_allocations`**| `id` (UUID)| `sale_item_id -> sale_items.id`| Split ledger: **30% Admin row** and **70% Seller row** per eligible line. |
| **`sale_status_history`**| `id` (UUID)| `sale_id -> sales.id` | Immutable lifecycle log (`confirmed`, `completed`, `refunded`). |
| **`audit_logs`** | `id` (UUID) | `actor_profile_id` | System audit trail for security events, price adjustments, and seller changes. |

---

## 🔒 4. Supabase Row Level Security (RLS) Policies

All tables exposed to client APIs have Row Level Security enabled. Below are core policy patterns:

```sql
-- 1. Enable RLS on core tables
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profit_allocations ENABLE ROW LEVEL SECURITY;

-- 2. Public / Customer Read Policy: Only published, active products
CREATE POLICY "Public reads active products"
ON public.products
FOR SELECT
USING (status = 'active');

-- 3. Seller Read Policy: Only access products belonging to seller's authorized store
CREATE POLICY "Seller reads own store products"
ON public.products
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sellers s
    JOIN public.seller_stores ss ON ss.seller_id = s.id
    WHERE s.profile_id = auth.uid()
      AND ss.store_id = products.store_id
      AND s.status = 'active'
  )
);

-- 4. Seller Sales Isolation: Sellers only view sales belonging to their store
CREATE POLICY "Seller reads own store sales"
ON public.sales
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.sellers s
    JOIN public.seller_stores ss ON ss.seller_id = s.id
    WHERE s.profile_id = auth.uid()
      AND ss.store_id = sales.store_id
      AND s.status = 'active'
  )
);

-- 5. Customer Privacy: Customers only read their own likes and cart
CREATE POLICY "Customer reads own cart"
ON public.carts
FOR ALL
TO authenticated
USING (
  customer_id IN (
    SELECT id FROM public.customers WHERE profile_id = auth.uid()
  )
);
```

---

## ⚡ 5. Atomic Sale & Stock Confirmation (PL/pgSQL Function)

To guarantee that inventory cannot become negative and that profit allocations are created simultaneously, sale confirmation is executed as an atomic database function:

```sql
CREATE OR REPLACE FUNCTION public.record_confirmed_sale(
  p_store_id uuid,
  p_seller_profile_id uuid,
  p_variant_id uuid,
  p_quantity integer,
  p_selling_price numeric(12,2),
  p_payment_method text DEFAULT 'cash'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_sale_id uuid;
  v_sale_item_id uuid;
  v_current_stock integer;
  v_cost_price numeric(12,2);
  v_product_id uuid;
  v_product_name text;
  v_distributable_profit numeric(12,2);
  v_admin_share numeric(12,2);
  v_seller_share numeric(12,2);
BEGIN
  -- 1. Lock the inventory balance row to prevent race conditions
  SELECT ib.quantity_on_hand, pv.cost_price, pv.product_id, p.name
  INTO v_current_stock, v_cost_price, v_product_id, v_product_name
  FROM public.inventory_balances ib
  JOIN public.product_variants pv ON pv.id = ib.variant_id
  JOIN public.products p ON p.id = pv.product_id
  WHERE ib.variant_id = p_variant_id
  FOR UPDATE;

  -- 2. Validate sufficient physical stock
  IF v_current_stock < p_quantity THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK: Requested %, Available %', p_quantity, v_current_stock;
  END IF;

  -- 3. Calculate financial metrics
  v_distributable_profit := (p_selling_price - v_cost_price) * p_quantity;
  v_admin_share := ROUND(v_distributable_profit * 0.30, 2);
  v_seller_share := v_distributable_profit - v_admin_share; -- Guarantees 100% reconciliation

  -- 4. Create Sale Header
  INSERT INTO public.sales (
    store_id, created_by, status, subtotal, grand_total
  ) VALUES (
    p_store_id, p_seller_profile_id, 'completed', p_selling_price * p_quantity, p_selling_price * p_quantity
  ) RETURNING id INTO v_sale_id;

  -- 5. Create Sale Item with Frozen Price/Cost Snapshots
  INSERT INTO public.sale_items (
    sale_id, product_id, variant_id, product_name_snapshot, quantity,
    unit_selling_price, unit_cost_snapshot, line_total, distributable_profit
  ) VALUES (
    v_sale_id, v_product_id, p_variant_id, v_product_name, p_quantity,
    p_selling_price, v_cost_price, p_selling_price * p_quantity, v_distributable_profit
  ) RETURNING id INTO v_sale_item_id;

  -- 6. Decrement Inventory Balance
  UPDATE public.inventory_balances
  SET quantity_on_hand = quantity_on_hand - p_quantity,
      updated_at = now()
  WHERE variant_id = p_variant_id;

  -- 7. Insert Audit Inventory Movement
  INSERT INTO public.inventory_movements (
    variant_id, movement_type, quantity_delta, reference_type, reference_id, performed_by
  ) VALUES (
    p_variant_id, 'sale', -p_quantity, 'sale', v_sale_id, p_seller_profile_id
  );

  -- 8. Insert 30% Admin & 70% Seller Profit Allocations
  INSERT INTO public.profit_allocations (
    sale_item_id, beneficiary_type, share_percent, amount, status
  ) VALUES
    (v_sale_item_id, 'admin', 30.00, v_admin_share, 'payable'),
    (v_sale_item_id, 'seller', 70.00, v_seller_share, 'payable');

  RETURN v_sale_id;
END;
$$;
```

---

## 💻 6. PostgreSQL DDL Starter Schema

```sql
-- Enable Cryptographic Functions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles & Roles
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  phone text UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Stores & Sellers
CREATE TABLE public.stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_name text NOT NULL,
  store_code text NOT NULL UNIQUE,
  whatsapp_phone text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended')),
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.sellers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id),
  seller_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'suspended')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.seller_stores (
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  membership_role text NOT NULL DEFAULT 'owner',
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (seller_id, store_id)
);

-- 3. Products & Variants
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id),
  name text NOT NULL,
  description text,
  product_code text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'inactive', 'archived')),
  created_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, product_code)
);

CREATE TABLE public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_name text NOT NULL,
  sku text NOT NULL UNIQUE,
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  list_price numeric(12,2) NOT NULL CHECK (list_price >= 0),
  cost_price numeric(12,2) NOT NULL CHECK (cost_price >= 0),
  selling_price numeric(12,2) NOT NULL CHECK (selling_price >= 0),
  discount_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (discount_percent BETWEEN 0 AND 100),
  is_default boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX one_default_variant_per_product
ON public.product_variants(product_id)
WHERE is_default = true;

-- 4. Inventory Balances & Movement Ledger
CREATE TABLE public.inventory_balances (
  variant_id uuid PRIMARY KEY REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  quantity_on_hand integer NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  reorder_level integer NOT NULL DEFAULT 5 CHECK (reorder_level >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.inventory_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id uuid NOT NULL REFERENCES public.product_variants(id),
  movement_type text NOT NULL CHECK (
    movement_type IN ('opening', 'purchase', 'sale', 'return', 'adjustment', 'damage', 'reservation_release')
  ),
  quantity_delta integer NOT NULL CHECK (quantity_delta <> 0),
  reference_type text,
  reference_id uuid,
  note text,
  performed_by uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_inventory_movements_variant_time
ON public.inventory_movements(variant_id, created_at DESC);
```
