# 🚀 Sofiya Bangles — Developer Onboarding & AI Prompting Guide

> **New Team Member Handbook • Architectural Rules • Code Conventions • Master AI Prompts**  
> *Version 1.0 • 14 November 2026 • Accelerate Development with AI Agents*

![Developer Experience](https://img.shields.io/badge/DX-Fast%20Onboarding-E8436E?style=for-the-badge)
![AI Prompting](https://img.shields.io/badge/AI%20Prompts-Production%20Ready-2563EB?style=for-the-badge)
![Monorepo](https://img.shields.io/badge/Monorepo-pnpm%20Workspaces-3ECF8E?style=for-the-badge)

---

## 🌟 1. Welcome to Sofiya Bangles!

Welcome to the team! **Sofiya Bangles** is an omnichannel multi-store platform transforming local physical jewellery boutiques into connected digital powerhouses.

Before you write a single line of code, review the **Five Golden Invariants** that govern this codebase:

```mermaid
graph TD
    Rule1["1️⃣ Zero-Trust Frontend<br/>Never calculate stock or profit on Web or Mobile"]
    Rule2["2️⃣ Atomic Transactions<br/>Sales, stock deductions, and 30/70 splits commit together"]
    Rule3["3️⃣ Precise Currency<br/>Always use NUMERIC(12,2), never JavaScript floating numbers"]
    Rule4["4️⃣ Strict Multi-Tenancy<br/>Every query must be scoped to the seller's active store_id"]
    Rule5["5️⃣ Token-Driven UI<br/>Use canonical design tokens (docs/design.md), no arbitrary hex"]

    Rule1 --- Rule2 --- Rule3 --- Rule4 --- Rule5
```

---

## 💻 2. Local Development Quickstart

### Prerequisites
- **Node.js:** `>= 22.0.0`
- **pnpm:** `12.18.0` (Enforce via Corepack)
- **Docker Desktop:** For local Supabase containerization

### 1-Minute Setup Commands
```powershell
# 1. Enable Corepack & activate pnpm
corepack enable
corepack prepare pnpm@12.18.0 --activate

# 2. Install monorepo dependencies
pnpm install

# 3. Create your local environment file
Copy-Item .env.example .env

# 4. Start local development servers
pnpm dev:web      # Starts Next.js Web on http://localhost:3000
pnpm dev:mobile   # Starts React Native Metro bundler
pnpm dev:api      # Starts Express API server on http://localhost:5000
```

---

## 🧠 3. Master AI Prompting Guide

When working with AI coding assistants (Google Antigravity, Cursor, Claude Code, GitHub Copilot), feeding the right context ensures **bug-free, architecturally sound code on the first try**.

### 🌟 Universal AI Context Header (Paste at the start of any AI conversation)
```text
You are an expert full-stack developer working on the Sofiya Bangles project.
Project Architecture:
- Monorepo: pnpm workspaces (apps/web, apps/mobile, apps/api, packages/*)
- Stack: Next.js 15 (Web), React Native Expo (Mobile), Node.js/Express (API), Supabase PostgreSQL.
- Design Tokens: Sofiya Rose (#E8436E), Bangle Gold (#D4AF37), Sapphire Blue (#2563EB), Terracotta (#C25B3E), Inter + Playfair Display.
- Business Logic: Multi-store tenancy, atomic sales with stock deduction, 30% Admin / 70% Seller distributable profit split.
- Strict Rule: Never calculate profit on client, never expose cost_price to customer APIs, and use NUMERIC(12,2) for money.
```

---

### 📋 Copy-Paste Prompt Templates for Developers

#### 🎯 Template 1: Creating a New API Service & Route
```text
I need to implement a new API module for [Feature Name, e.g. Customer Reviews] in `apps/api`.
Requirements:
1. Define the Zod request validation schema in `packages/validation` or `apps/api/src/modules/[feature]`.
2. Implement the service layer with strict multi-tenant checking (verify store_id via seller_stores).
3. If this modifies stock or finance, wrap the logic in a database transaction with row-level locks.
4. Structure the controller to return the standard JSON envelope: { success: true, data: ..., error: null }.
5. Write an automated integration test using Vitest and Supertest testing success and 403 Forbidden paths.
```

#### 🎯 Template 2: Generating a Database Migration & RLS Policy
```text
Write a Supabase PostgreSQL migration file under `supabase/migrations/<timestamp>_[name].sql`.
Requirements:
1. Create table [table_name] with UUID primary keys (gen_random_uuid()) and timestamptz audit timestamps.
2. Ensure monetary columns use NUMERIC(12,2) with CHECK (column >= 0).
3. Add foreign keys with ON DELETE RESTRICT for financial/inventory integrity.
4. Enable ROW LEVEL SECURITY (RLS) on the table.
5. Create policies for:
   - Super Admin: Full read/write access.
   - Seller: Scoped strictly to stores they own via `seller_stores`.
   - Customer / Public: Read-only access to active public records (concealing confidential fields).
```

#### 🎯 Template 3: Creating a Web Component with Design Tokens
```text
Create a responsive React component `[ComponentName]` under `apps/web/src/components/`.
Requirements:
1. Follow the Sofiya Bangles Brand Guidelines in `docs/design.md`.
2. Primary button / CTA must use the Sofiya Rose gradient (#E8436E -> #CC3366) with white text.
3. Pricing must be displayed using the Terracotta token (#C25B3E).
4. Ratings / badges must use Bangle Gold (#D4AF37) only as an accent.
5. Ensure WCAG 2.2 AA contrast and include loading skeleton and error boundary states.
```

#### 🎯 Template 4: Creating a React Native Mobile Screen
```text
Create a React Native screen `[ScreenName]` under `apps/mobile/src/screens/`.
Requirements:
1. Support both iOS and Android with smooth 60fps scrolling.
2. Interactive touch targets must be at least 44x44 pt.
3. For WhatsApp enquiry, generate the deep-link URL: `whatsapp://send?phone=${storePhone}&text=${encodedMessage}` with a web fallback `https://wa.me/...`.
4. Group cart items by store if the cart contains items from multiple stores.
5. Consume the shared API client and handle network disconnects with a retry banner.
```

#### 🎯 Template 5: Writing Concurrency & Edge-Case Tests
```text
Write a concurrency test for the sale recording endpoint `POST /api/v1/seller/sales`.
Scenario:
- A product variant has exactly 1 unit remaining in stock.
- Two simultaneous requests attempt to buy that 1 unit concurrently.
- Verify that exactly one transaction succeeds (201 Created) and the other fails with (400 INSUFFICIENT_STOCK).
- Verify that stock never becomes negative and profit allocations are only created for the successful sale.
```

---

## 📚 4. Project Documentation Map

| For information regarding... | Read this document: |
| :--- | :--- |
| **Visual Workflows & UML Diagrams** | [`docs/architecture/workflows.md`](./architecture/workflows.md) |
| **Brand Colors, Tokens & Design System** | [`docs/design.md`](./design.md) |
| **Database Schema, DDL & RLS Policies** | [`docs/database/database-design.md`](./database/database-design.md) |
| **REST Endpoints & Payloads** | [`docs/api/api-specification.md`](./api/api-specification.md) |
| **Business Model & Profit Splits** | [`docs/business-requirements.md`](./business-requirements.md) |
| **Functional Requirements (FR-001...)** | [`docs/functional-requirements.md`](./functional-requirements.md) |
| **Technical Requirements (TRD)** | [`docs/architecture/solution-architecture.md`](./architecture/solution-architecture.md) |
| **Security, RBAC & Anti-IDOR** | [`docs/security/security-and-compliance.md`](./security/security-and-compliance.md) |
