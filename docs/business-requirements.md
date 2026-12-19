# 📋 Sofiya Bangles — Business Requirements & Product Concept (BRD)

> **Multi-Store Jewellery Management & E-Commerce Platform**  
> *Version 1.0 • 14 November 2026 • Platform Concept & Business Rules*

![Business Model](https://img.shields.io/badge/Business%20Model-Multi--Store%20Jewellery%20Platform-E8436E?style=for-the-badge)
![Profit Split](https://img.shields.io/badge/Profit%20Split-30%25%20Admin%20%7C%2070%25%20Seller-D4AF37?style=for-the-badge)
![Target Users](https://img.shields.io/badge/Target%20Users-Admin%20%7C%20Sellers%20%7C%20Customers-2563EB?style=for-the-badge)

---

## 🎯 1. Executive Summary

**Sofiya Bangles** is an omnichannel, multi-store jewellery commerce and management platform designed to connect a central business administrator, independent physical jewellery stores (sellers), and retail customers into one cohesive ecosystem.

```mermaid
graph TD
    Admin["👑 Central Admin<br/>Platform oversight, seller approvals, 30% profit split"]
    SellerA["🏬 Store A (Seller)<br/>Gold & Polki Bangles"]
    SellerB["🏬 Store B (Seller)<br/>Glass & Velvet Bangles"]
    SellerC["🏬 Store C (Seller)<br/>Bridal Chooda Sets"]
    Customer["📱 Customer (Web / Mobile)<br/>Discover, Favourite, Cart, WhatsApp Enquiry"]

    Admin --- SellerA
    Admin --- SellerB
    Admin --- SellerC
    Customer -->|Browse Combined Catalogue| SellerA
    Customer -->|Direct WhatsApp Enquiry| SellerB
    Customer -->|Verified Review| SellerC
```

### The Core Value Proposition:
1. **For Customers:** Discover exquisite bangles across multiple trusted stores, browse by precise size/color, save favourites, and chat directly with verified store owners over WhatsApp.
2. **For Sellers:** A mobile-first storefront and digital stock register that replaces physical paper books, avoids overselling, and calculates net profits automatically.
3. **For Central Admin:** A bird's-eye view of all stores, sales volumes, stock turnover, and automated 30% / 70% profit share allocations.

---

## 🔍 2. Background & Problem Statement

Local jewellery merchants and bangle artisans face systemic operational bottlenecks:

| Traditional Challenge | Real-World Impact | Sofiya Bangles Digital Solution |
| :--- | :--- | :--- |
| **Fragmented Product Displays** | Photos are scattered across personal WhatsApp statuses and unindexed phone galleries. | **Unified Digital Catalogue:** Store-tagged, categorized, searchable by SKU, design, and size. |
| **Manual Stock Registers** | Sales written in paper notebooks lead to inaccurate stock and accidental double-selling. | **Real-Time Stock Ledger:** Atomic inventory deductions upon sale confirmation with full audit movement history. |
| **Blind Sales Tracking** | Platform owners cannot verify which store or branch sold which items. | **Transparent Sales Snapshot:** Store-level and seller-level transaction logs. |
| **Messy Profit Splits** | Calculating revenue, subtract costs, and sharing margins requires cumbersome manual spreadsheets. | **Automated Profit Engine:** Rule-based split: **30% Admin / 70% Seller** of distributable profit. |
| **Customer Friction** | Customers have to physically visit multiple shops or message random phone numbers to find sizes. | **Omnichannel Discovery:** Web + Mobile app with live stock indicator and prefilled WhatsApp enquiry links. |

---

## 👑 3. User Roles & Permission Matrix

```mermaid
classDiagram
    class SuperAdmin {
        +Platform Oversight
        +Approve/Deactivate Stores
        +Consolidated Financials
        +30% Profit Allocation
    }
    class StoreAdmin_Seller {
        +Manage Store Catalogue
        +Update Stock & Cost
        +Record Confirmed Sales
        +70% Profit Share
    }
    class Customer {
        +Browse Catalogues
        +Like & Save Favourites
        +Manage Shopping Cart
        +Initiate WhatsApp Enquiry
        +Submit Verified Review
    }
    SuperAdmin <|-- StoreAdmin_Seller : Governs
    StoreAdmin_Seller <|-- Customer : Serves
```

### Role Capabilities in Detail

| Feature Area | Super Admin | Store Seller | Customer | Public Visitor |
| :--- | :---: | :---: | :---: | :---: |
| **Store Management** | Create, approve, deactivate | Manage own profile | View public profile | View public profile |
| **Catalogue Management** | View all stores | Manage own products/variants | Browse & search | Browse & search |
| **Cost & Profit Access** | View all financial reports | View own store earnings | **Hidden** | **Hidden** |
| **Inventory Movements** | Platform-wide audit | Adjust & record store stock | View availability only | View availability only |
| **Sales Recording** | Audit all transactions | Record sales for own store | View purchase history | No access |
| **WhatsApp Enquiry** | Configure routing | Receive customer enquiries | Send prefilled enquiry | Send prefilled enquiry |
| **Likes & Favourites** | N/A | N/A | Sync across devices | Local session only |
| **Customer Reviews** | Moderate / audit | View own product reviews | Submit (verified purchase) | Read published reviews |

---

## 💎 4. Product, Model & Pricing Architecture

Jewellery demands a distinction between the catalogue item and sellable sizes:

```mermaid
flowchart TD
    Product["💍 Parent Product: 'Royal Kundan Bangle Set'<br/>Store: Sofiya Flagship • Category: Bridal"] --> V1["Variant 1: Size 2.4 (SKU: BG-201-24)<br/>Cost: ₹600 • List: ₹1,200 • Discount: 10% • Selling: ₹1,080 • Stock: 15"]
    Product --> V2["Variant 2: Size 2.6 (SKU: BG-201-26)<br/>Cost: ₹600 • List: ₹1,200 • Discount: 10% • Selling: ₹1,080 • Stock: 22"]
    Product --> V3["Variant 3: Size 2.8 (SKU: BG-201-28)<br/>Cost: ₹650 • List: ₹1,300 • Discount: 10% • Selling: ₹1,170 • Stock: 8"]
```

### Precise Pricing Definitions:
> [!IMPORTANT]
> **Resolution of "Actual Price":**  
> To protect commercial integrity, the system strictly separates:
> 1. **`list_price` (Display Price):** The original MRP / benchmark price shown to customers.
> 2. **`cost_price` (Acquisition Cost):** The seller's wholesale acquisition cost. **Strictly confidential** (never sent to customers).
> 3. **`selling_price` (Customer Price):** The discounted price customer pays:
>    $$\text{selling\_price} = \text{list\_price} \times \left(1 - \frac{\text{discount\_percent}}{100}\right)$$

---

## 💰 5. The 30% / 70% Profit Sharing Model

The platform operates on an agreed commercial partnership:

```mermaid
pie title Profit Split of Distributable Profit
    "Seller Share (70%)" : 70
    "Admin Platform Share (30%)" : 30
```

### The Formula
For every completed sale line item:
$$\text{Net Revenue} = \text{Selling Price} \times \text{Quantity Sold}$$
$$\text{Product Cost} = \text{Unit Cost Price Snapshot} \times \text{Quantity Sold}$$
$$\text{Distributable Profit} = \text{Net Revenue} - \text{Product Cost} - \text{Approved Deductions}$$

$$\text{Admin Allocation} = \text{Distributable Profit} \times 0.30$$
$$\text{Seller Allocation} = \text{Distributable Profit} \times 0.70$$

#### Practical Case Study:
- **Product:** Velvet Glass Bangle Set (2 Boxes)
- **Unit Cost Price:** ₹500
- **Unit Selling Price:** ₹800
- **Quantity:** 2 boxes
- **Gross Revenue:** ₹1,600
- **Total Cost:** ₹1,000
- **Distributable Profit:** ₹600
- **Admin Allocation (30%):** **₹180**
- **Seller Allocation (70%):** **₹420**

> [!TIP]
> **Snapshot Immutability:** Historical profit calculations are stored as immutable snapshots at the exact time of sale. If a seller later changes their wholesale cost in the catalogue, past financial records remain 100% untouched.

---

## 📱 6. WhatsApp Commerce Flow vs Confirmed Sale

A fundamental business rule governs how orders transition:

```mermaid
stateDiagram-v2
    direction LR
    Browse: Customer Browses Product
    WhatsApp: Opens WhatsApp with Prefilled Text
    Chat: Direct Negotiation on Delivery/Payment
    SaleConfirmed: Seller Records Sale in Sofiya App
    StockDeducted: Inventory Deducted & Profit Split Locked

    Browse --> WhatsApp: Taps "Buy Through WhatsApp"
    WhatsApp --> Chat: External Communication
    Chat --> SaleConfirmed: Agreement Reached
    SaleConfirmed --> StockDeducted: Atomic Transaction
```

| Lifecycle State | Description | Stock Impact | Financial Impact |
| :--- | :--- | :---: | :---: |
| **1. Customer Likes / Carts** | Customer saves product for review. | **None** | None |
| **2. WhatsApp Enquiry** | Prefilled deep link opens WhatsApp chat. | **None** | None |
| **3. Negotiation** | Seller and customer talk off-platform. | **None** | None |
| **4. Confirmed Sale** | Seller opens app and submits sale record. | **-Qty (Deducted)** | **Profit Ledger Created** |
| **5. Return / Refund** | Customer returns product (if policy allows). | **+Qty (Restocked)** | **Reversal Entry Logged** |

---

## 📈 7. Success Measures & Key Performance Indicators (KPIs)

- **Inventory Accuracy:** 100% parity between physical box counts and `inventory_balances` table.
- **Overselling Incidents:** **0 incidents** (guaranteed via database row-level locking on checkout).
- **Enquiry-to-Sale Conversion:** Target > 25% conversion of recorded WhatsApp enquiry links.
- **Onboarding Speed:** Store setup and initial 50 product uploads in under 2 hours.
- **Data Isolation:** **0 cross-store leaks** (enforced by Supabase RLS and server authorization).
