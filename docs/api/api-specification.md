# 🌐 Sofiya Bangles — REST API Specification & Endpoint Contracts

> **Standard Envelopes • Authentication • Endpoint Catalog • Request & Response Schemas**  
> *Version 1.0 • 14 November 2026 • Contract between Web, Mobile & Backend*

![API Version](https://img.shields.io/badge/API-v1.0.0-E8436E?style=for-the-badge)
![Base URL](https://img.shields.io/badge/Base%20URL-%2Fapi%2Fv1-2563EB?style=for-the-badge)
![Format](https://img.shields.io/badge/Format-JSON%20REST-3ECF8E?style=for-the-badge)

---

## 🧭 1. Standard Protocol & Response Envelopes

Every endpoint in the Sofiya Bangles system uses versioned paths: `/api/v1/...`.  
All HTTP bodies are encoded as UTF-8 JSON.

### 200 OK — Standard Success Envelope
```json
{
  "success": true,
  "data": {
    "id": "7b8e1f56-9a22-482a-a929-1b326cb682b1",
    "name": "Traditional Kundan Bangles Set",
    "sku": "BG-1001-RED-2.6",
    "selling_price": 1299.00
  },
  "meta": {
    "page": 1,
    "pageSize": 20,
    "total": 142
  },
  "error": null
}
```

### 4xx / 5xx — Standard Error Envelope
```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "The requested variant currently has only 2 units available in stock.",
    "details": {
      "variant_id": "7b8e1f56-9a22-482a-a929-1b326cb682b1",
      "available_quantity": 2,
      "requested_quantity": 5
    }
  }
}
```

### Standard Error Codes
- `UNAUTHORIZED`: Missing or invalid Bearer JWT token.
- `FORBIDDEN`: User lacks role permissions or is attempting cross-store data access.
- `VALIDATION_ERROR`: Zod schema failure; field-level validation errors returned in `details`.
- `NOT_FOUND`: Resource does not exist or is soft-deleted.
- `INSUFFICIENT_STOCK`: Attempting to record a sale or cart item exceeding available stock.
- `SKU_CONFLICT`: Provided variant SKU is already registered.
- `INTERNAL_ERROR`: Unexpected server error (sanitized; database stack traces stripped).

---

## 🔑 2. Authentication & Headers

| Header | Description | Example |
| :--- | :--- | :--- |
| `Authorization` | Bearer JWT token issued by Supabase Auth | `Bearer eyJhbGciOiJIUzI1...` |
| `Content-Type` | Payload content type | `application/json` |
| `Idempotency-Key`| Optional UUID for critical writes (sales) | `Idempotency-Key: c9d0231c-3e61...` |

---

## 📑 3. Endpoint Catalog by Module

### 3.1 Authentication & Profiles
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/auth/login` | Public | Authenticate user; returns JWT session and role profile. |
| `POST` | `/api/v1/auth/logout` | Authenticated | Invalidate active session and clear client cookies. |
| `GET` | `/api/v1/auth/me` | Authenticated | Retrieve authenticated user profile, roles, and assigned store IDs. |

### 3.2 Super Admin: Store & Seller Management
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/admin/sellers` | Admin | List all sellers with status, store assignment, and search filters. |
| `POST` | `/api/v1/admin/sellers` | Admin | Create or invite a new seller. |
| `PATCH` | `/api/v1/admin/sellers/:id/status` | Admin | Activate, suspend, or deactivate a seller account. |
| `GET` | `/api/v1/admin/stores` | Admin | List all registered stores with review status. |
| `POST` | `/api/v1/admin/stores` | Admin | Create and configure a new physical store entity. |
| `PATCH` | `/api/v1/admin/stores/:id` | Admin | Update store status, official WhatsApp contact, or address. |

### 3.3 Product Catalogue & Variant Management
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/products` | Public | Public paginated catalogue; filter by category, store, size, price. |
| `GET` | `/api/v1/products/:id` | Public | Rich product detail; variants, images, live availability (costs stripped). |
| `POST` | `/api/v1/seller/products` | Seller / Admin | Create product with variants, SKUs, images, cost, and opening stock. |
| `PATCH` | `/api/v1/seller/products/:id` | Seller / Admin | Update product details, prices, discounts, or toggle active status. |
| `DELETE` | `/api/v1/seller/products/:id` | Seller / Admin | Soft-archive product listing. |

### 3.4 Customer Favourites & Cart
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/me/likes` | Customer | Fetch authenticated customer's liked wishlist. |
| `POST` | `/api/v1/me/likes` | Customer | Save product to wishlist (`{ "product_id": "uuid" }`). |
| `DELETE` | `/api/v1/me/likes/:productId`| Customer | Remove product from wishlist. |
| `GET` | `/api/v1/me/cart` | Customer | Retrieve customer shopping cart grouped by store. |
| `POST` | `/api/v1/me/cart/items` | Customer | Add variant to cart (`{ "variant_id": "uuid", "quantity": 1 }`). |
| `PATCH` | `/api/v1/me/cart/items/:id` | Customer | Update requested variant quantity. |
| `DELETE` | `/api/v1/me/cart/items/:id` | Customer | Remove line item from cart. |

### 3.5 WhatsApp Enquiries
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/enquiries` | Public / Customer | Log enquiry intent; returns store WhatsApp phone and prefilled text. |
| `GET` | `/api/v1/seller/enquiries` | Seller / Admin | List WhatsApp enquiry history for authorized store. |

### 3.6 Sales & Orders (Atomic Transactions)
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/v1/seller/sales` | Seller / Admin | **Record confirmed sale**; atomically deducts stock and splits profit. |
| `GET` | `/api/v1/seller/sales` | Seller | List sales history for seller's authorized store. |
| `GET` | `/api/v1/seller/sales/:id` | Seller | View detailed sale lines, snapshots, and earnings breakdown. |
| `GET` | `/api/v1/admin/sales` | Admin | Cross-store platform sales dashboard with date filters. |

### 3.7 Inventory Engine
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/seller/inventory` | Seller / Admin | View real-time stock balances and low-stock warnings per SKU. |
| `POST` | `/api/v1/seller/inventory/adjustments` | Seller / Admin | Log manual stock corrections (damaged, restocked, intake). |
| `GET` | `/api/v1/seller/inventory/movements` | Seller / Admin | Read immutable stock movement ledger. |

### 3.8 Profit & Commercial Reports
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/admin/reports/profit` | Admin | Platform-wide profit summary: revenue, cost, margin, 30% Admin share. |
| `GET` | `/api/v1/seller/reports/profit` | Seller | Store-level profit summary: sales, cost, margin, 70% Seller earnings. |
| `GET` | `/api/v1/reports/products/:id/profit` | Seller / Admin | Detailed product breakdown: units stocked, sold, left, gross profit. |

---

## 📦 4. Sample Payloads

### POST `/api/v1/seller/products` (Create Product)
```json
{
  "name": "Handmade Bridal Chooda Set",
  "description": "Traditional red and cream bridal bangle set with gold accents.",
  "category_ids": ["c1e2b3a4-5678-90ab-cdef-111122223333"],
  "variants": [
    {
      "variant_name": "Size 2.4",
      "sku": "CHD-902-24",
      "attributes": { "size": "2.4", "color": "Maroon Red" },
      "list_price": 2400.00,
      "cost_price": 1400.00,
      "discount_percent": 15.00,
      "initial_stock": 20
    },
    {
      "variant_name": "Size 2.6",
      "sku": "CHD-902-26",
      "attributes": { "size": "2.6", "color": "Maroon Red" },
      "list_price": 2400.00,
      "cost_price": 1400.00,
      "discount_percent": 15.00,
      "initial_stock": 25
    }
  ],
  "image_urls": [
    "https://res.cloudinary.com/sofiya/image/upload/v1/products/chooda-front.jpg"
  ]
}
```

### POST `/api/v1/seller/sales` (Record Confirmed Sale)
```json
{
  "variant_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "quantity": 2,
  "unit_selling_price": 2040.00,
  "payment_method": "upi",
  "customer_note": "Sale negotiated over WhatsApp with customer Ayesha."
}
```

### Response: 201 Created
```json
{
  "success": true,
  "data": {
    "sale_id": "e3b0c442-98fc-1c14-9afb-4c8996fb9242",
    "sale_number": "SL-10459",
    "total_revenue": 4080.00,
    "total_cost": 2800.00,
    "distributable_profit": 1280.00,
    "admin_share_30": 384.00,
    "seller_share_70": 896.00,
    "remaining_stock": 18
  },
  "meta": null,
  "error": null
}
```
