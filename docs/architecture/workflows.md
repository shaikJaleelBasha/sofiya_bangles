# 🔄 Sofiya Bangles — Visual Workflows & System Journeys

> **Comprehensive End-to-End Workflow Specifications, UML Diagrams & Visual Guides**  
> *Version 1.0 • 14 November 2026 • Architectural Blueprint for Frontend, Mobile, Backend & QA*

![Workflows](https://img.shields.io/badge/Architecture-End--to--End%20Workflows-E8436E?style=for-the-badge)
![Status](https://img.shields.io/badge/Status-Specification%20Approved-success?style=for-the-badge)
![Transactions](https://img.shields.io/badge/Integrity-Atomic%20Transactions-2563EB?style=for-the-badge)

---

## 📑 Workflows Index

1. [Workflow 6.1: Store Registration & Seller Onboarding](#-workflow-61-store-registration--seller-onboarding)
2. [Workflow 6.2: Seller Adds a Product with Variants & Pricing](#-workflow-62-seller-adds-a-product-with-variants--pricing)
3. [Workflow 6.3: Customer Discovers & Enquires via WhatsApp](#-workflow-63-customer-discovers--enquires-via-whatsapp)
4. [Workflow 6.4: Seller Confirms & Records a Sale (Atomic Transaction)](#-workflow-64-seller-confirms--records-a-sale)
5. [Workflow 6.5: View Earnings, Profit Allocation & Store Performance](#-workflow-65-view-earnings--store-performance)

---

## 🏪 Workflow 6.1: Store Registration & Seller Onboarding

> **Goal:** Onboard a new physical jewellery store to the multi-tenant platform and assign authorized sellers under strict verification, approval, and role-based permissions.

### 🖼️ Workflow Architecture Diagram
![Workflow 6.1 - Store Registration & Seller Onboarding](../assets/images/workflow-6.1-seller-onboarding.jpg)

### 👥 Actors & Role Boundaries
- **Super Admin (Platform Admin):** Platform-level administrator. Reviews store documentation, verifies compliance, and activates/deactivates stores.
- **Store Owner / Store Admin:** Physical business owner. Registers store details, configures store WhatsApp contact, and invites/approves store sellers.
- **Seller (Store Operator):** Individual salesperson or branch manager. Requests access or accepts an invitation, managing store products and recording sales.

### 🔄 UML Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Owner as Store Owner (Admin)
    participant System as Sofiya API (Node/Express)
    actor SuperAdmin as Super Admin (Platform)
    actor Seller as Store Seller
    
    Owner->>System: 1. Register Store (Business name, location, WhatsApp number)
    System->>System: 2. Create store record (Status: "Pending Review")
    System-->>SuperAdmin: Notify new store pending review
    SuperAdmin->>System: 3. Inspect store profile & verify business details
    SuperAdmin->>System: 4. Activate Store (Status: "Active")
    System-->>Owner: 5. Store Activated Notification
    Owner->>System: 6. Invite Seller or Approve Seller Request
    System->>System: 7. Link Seller identity to Store in `seller_stores`
    System-->>Seller: 8. Grant scoped access token with assigned store permissions
```

### 🚦 State Transitions & Lifecycle

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Registered_PendingReview: Store Owner Submits
    Registered_PendingReview --> Under_Review: Admin Inspects
    Under_Review --> Active_Approved: Admin Approves
    Under_Review --> Rejected: Info Incomplete
    Active_Approved --> Inactive_Disabled: Temporary Suspension
    Inactive_Disabled --> Active_Approved: Re-activation
```

### 🛡️ Key Business Rules
1. **Super Admin Gate:** No store can publish products or receive enquiries until the Super Admin explicitly approves and marks the store as `active`.
2. **Dynamic WhatsApp Resolution:** The store's WhatsApp number is stored in the database and retrieved server-side; it is never hardcoded in client bundles.
3. **Single Store Scoping (MVP):** In the initial release, a Seller belongs to exactly one store to maintain strict data isolation and simplify accounting.
4. **Audit Trail:** Every status change (`pending` → `active` → `suspended`) logs actor profile ID, timestamp, and justification reason in `audit_logs`.

---

## 💍 Workflow 6.2: Seller Adds a Product with Variants & Pricing

> **Goal:** Allow an authorized Seller to create a rich jewellery catalogue listing complete with categories, high-resolution photography, independently stocked variants (sizes/models), cost price, and discount pricing.

### 🖼️ Workflow Architecture Diagram
![Workflow 6.2 - Seller Adds a Product](../assets/images/workflow-6.2-seller-add-product.jpg)

### 👣 End-to-End User Journey (UI Flow)

```mermaid
flowchart LR
    Step1["1️⃣ Open Product Management<br/>(Web / Mobile)"] --> Step2["2️⃣ Enter Product Details<br/>(Name, Description, Base Price)"]
    Step2 --> Step3["3️⃣ Upload Images<br/>(Cloudinary / Storage, 1:1 ratio)"]
    Step3 --> Step4["4️⃣ Assign Categories<br/>(Bangles, Bridal, Casual)"]
    Step4 --> Step5["5️⃣ Create Variants<br/>(Sizes: 2.4, 2.6, 2.8 with SKUs)"]
    Step5 --> Step6["6️⃣ Set Initial Stock & Cost<br/>(Inventory Balance + Movement)"]
    Step6 --> Step7["7️⃣ Save Listing<br/>(Draft, Pending, or Active)"]
```

### 🗄️ Simplified Data Model Relationship

```mermaid
erDiagram
    PRODUCT ||--|{ PRODUCT_VARIANT : "has variants"
    PRODUCT }|--|{ CATEGORY : "categorized under"
    PRODUCT_VARIANT ||--|| INVENTORY_BALANCE : "tracks stock"
    PRODUCT_VARIANT ||--|{ INVENTORY_MOVEMENT : "audit history"
    STORE ||--|{ PRODUCT : "owns"

    PRODUCT {
        uuid id PK
        uuid store_id FK
        text name
        text description
        text status "draft | active | inactive"
    }
    PRODUCT_VARIANT {
        uuid id PK
        uuid product_id FK
        text sku UK
        jsonb attributes "size, color"
        numeric list_price
        numeric cost_price
        numeric selling_price
        numeric discount_percent
    }
```

### 🛡️ Key Business Rules
1. **Permission Check:** The backend middleware verifies that the seller has an active profile and an active assignment to `store_id` before accepting the write.
2. **Atomic Product + Variant Creation:** The parent product, its category associations, its child variants, and opening inventory records are committed inside a single database transaction.
3. **Pricing Transparency:**
   $$\text{Selling Price} = \text{List Price} - \left( \text{List Price} \times \frac{\text{Discount \%}}{100} \right)$$
   Customer list price, seller acquisition cost, and customer selling price are stored as separate fields.
4. **SKU Uniqueness:** Every stock-bearing variant must have a unique SKU across the platform (e.g. `BG-1001-RED-2.4`).

---

## 💬 Workflow 6.3: Customer Discovers & Enquires via WhatsApp

> **Goal:** Enable customers to browse radiant jewellery designs, check live availability and pricing, and launch a prefilled, structured enquiry in WhatsApp directly to the owning store.

### 🖼️ Workflow Architecture Diagram
![Workflow 6.3 - Customer WhatsApp Enquiry](../assets/images/workflow-6.3-customer-whatsapp-enquiry.jpg)

### 🔄 Interaction Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Customer (App / Web)
    participant Backend as Sofiya Backend API
    participant StoreDB as Store Database
    actor WhatsApp as WhatsApp App
    actor Seller as Store Seller (Phone)
    
    Customer->>Backend: 1. Request product detail (`GET /api/v1/products/{id}`)
    Backend->>StoreDB: 2. Fetch live stock balance & pricing
    StoreDB-->>Backend: 3. Variant details, stock > 0, store WhatsApp #
    Backend-->>Customer: 4. Render product card, size selector & live availability
    Customer->>Customer: 5. Select Variant (Size 2.6) & Quantity (1)
    Customer->>Backend: 6. Tap "Enquire on WhatsApp" (`POST /api/v1/enquiries`)
    Backend->>StoreDB: 7. Record enquiry intent in `whatsapp_enquiries`
    Backend-->>Customer: 8. Return verified store phone & encoded prefilled text
    Customer->>WhatsApp: 9. Deep-link opens native WhatsApp with structured message
    WhatsApp->>Seller: 10. Customer sends message; Seller handles consultation
```

### 📱 Sample WhatsApp Prefilled Message Template

```text
Hi, I'm interested in this product from Sofiya Bangles:

🏷️ Product: Traditional Gold Bangles Set
📂 Category: Bangles
🆔 SKU: BG-1001-RED-2.6
📏 Variant: Size 2.6
🔢 Quantity: 1
💰 Displayed Price: ₹1,299
🔗 Product Link: https://sofiya.app/p/BG-1001-RED-2.6
🏬 Store: Sofiya Bangles Flagship Store

Please confirm availability and share payment/delivery options!
```

> [!CAUTION]
> **Enquiry vs Confirmed Sale Guardrail:**  
> Opening WhatsApp or sending a prefilled message is strictly an **enquiry channel**. It does **NOT** reserve stock, does **NOT** decrease inventory, and does **NOT** create a financial sale. The sale is only recorded when the Seller verifies the agreement in the application.

---

## 💰 Workflow 6.4: Seller Confirms & Records a Sale

> **Goal:** Record a confirmed commercial sale after negotiation, atomically deduct physical inventory, update the immutable movement ledger, and calculate gross margin and profit splits.

### 🖼️ Workflow Architecture Diagram
![Workflow 6.4 & 6.5 - Record Sale and View Earnings](../assets/images/workflow-6.4-6.5-sales-and-earnings.jpg)

### ⚡ Atomic Database Transaction Flow

```mermaid
sequenceDiagram
    autonumber
    actor Seller as Seller (App)
    participant API as Backend API
    participant DB as PostgreSQL Transaction
    
    Seller->>API: Submit Sale (`variant_id`, `qty`, `selling_price`, `customer_info`)
    Note over API,DB: BEGIN DATABASE TRANSACTION
    API->>DB: 1. Verify seller active & owns product's store
    API->>DB: 2. SELECT quantity_on_hand FROM inventory_balances FOR UPDATE
    DB-->>API: Returns current stock balance
    alt Stock < Requested Qty
        API-->>Seller: 400 Bad Request: INSUFFICIENT_STOCK
        Note over API,DB: ROLLBACK TRANSACTION
    else Stock >= Requested Qty
        API->>DB: 3. Insert into `sales` (Header totals)
        API->>DB: 4. Insert into `sale_items` (Snapshot cost & selling price)
        API->>DB: 5. Decrement `inventory_balances` by Qty
        API->>DB: 6. Insert into `inventory_movements` (Movement: 'sale', -Qty)
        API->>DB: 7. Calculate Distributable Profit & Insert `profit_allocations`
        Note over API,DB: COMMIT DATABASE TRANSACTION
        API-->>Seller: 201 Created: Sale #SL-10458 Recorded Successfully
    end
```

### 🧮 Financial Calculation Breakdown

$$\text{Gross Margin} = (\text{Unit Selling Price} - \text{Unit Cost Price}) \times \text{Quantity Sold}$$

$$\text{Distributable Profit} = \text{Gross Margin} - \text{Approved Expenses}$$

$$\text{Admin Share (30\%)} = \text{Distributable Profit} \times 0.30$$

$$\text{Seller Share (70\%)} = \text{Distributable Profit} \times 0.70$$

#### Numerical Example:
- **Unit Cost Price:** ₹800
- **Unit Selling Price:** ₹1,200
- **Quantity Sold:** 2 units
- **Total Revenue:** $2 \times ₹1,200 = ₹2,400$
- **Total Cost:** $2 \times ₹800 = ₹1,600$
- **Distributable Profit:** $₹2,400 - ₹1,600 = ₹800$
- **Admin Allocation (30%):** $₹800 \times 0.30 = ₹240$
- **Seller Allocation (70%):** $₹800 \times 0.70 = ₹560$

> [!NOTE]
> All currency arithmetic uses exact `NUMERIC(12,2)` precision. Any 1-paisa rounding remainder is deterministically allocated to ensure $\text{Admin Share} + \text{Seller Share} = \text{Distributable Profit}$.

---

## 📊 Workflow 6.5: View Earnings & Store Performance

> **Goal:** Provide Sellers with transparent, store-scoped earnings breakdowns, while providing Super Admins with consolidated cross-store oversight, stock velocity, and audit reports.

### 👥 User Stories & Access Hierarchy
- **As a Seller:**  
  *"I want to see my daily and monthly completed sales, revenue, gross margin, and payable earnings so that I have complete transparency on my payouts."*  
  *(Data Scope: Scoped strictly to the seller's assigned store via `seller_stores`)*
- **As a Super Admin / Store Admin:**  
  *"I want to monitor store-wide sales, product stock levels, inventory movement histories, top sellers, and platform profit summaries so that I can manage the health of the entire business."*  
  *(Data Scope: Cross-store platform visibility)*

### 📱 Dashboard Layout Comparison

```text
+---------------------------------------+   +---------------------------------------+
|        SELLER MOBILE DASHBOARD        |   |       STORE ADMIN WEB DASHBOARD       |
+---------------------------------------+   +---------------------------------------+
|  This Month                           |   |  Platform Overview (All Stores)       |
|  -----------------------------------  |   |  -----------------------------------  |
|  Total Sales:         ₹24,000         |   |  Total Revenue:       ₹2,40,000       |
|  Gross Margin:         ₹6,800         |   |  Platform Profit:       ₹68,000       |
|  My Earnings (70%):    ₹4,760         |   |  Admin Share (30%):     ₹20,400       |
|  -----------------------------------  |   |  Seller Share (70%):    ₹47,600       |
|  [📦 Stock Left: 14] [🏷️ Items Sold: 20] |   |  -----------------------------------  |
|  Recent Sales:                        |   |  Top Products | Low Stock | Sellers   |
|  - SL-10458: Bangles Set (₹1,200)     |   |  - Gold Bangle Set  (Sold: 40 | Left: 60)
|  - SL-10455: Bridal Set  (₹3,400)     |   |  - Glass Bangles    (Sold: 75 | Left: 125)
+---------------------------------------+   +---------------------------------------+
```

### 🛡️ Non-Negotiable Operational Guardrails
1. **Zero Negative Stock:** The database prohibits negative stock (`quantity_on_hand >= 0`). Two concurrent sales competing for the last item will resolve via row locking—one succeeds, the other is cleanly rejected with a friendly message.
2. **Snapshot Immutability:** When a sale is posted, `unit_selling_price` and `unit_cost_snapshot` are permanently frozen on `sale_items`. Subsequent edits to catalogue prices will never alter past financial records.
3. **Traceable Reversals:** If a customer returns a purchase, the system creates a compensating return record and inventory movement; historical sales rows are **never deleted**.
