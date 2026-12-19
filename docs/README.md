# 📚 Sofiya Bangles — Documentation Hub & Architecture Portal

> **The Single Source of Truth for the Sofiya Bangles Omnichannel Commerce Platform**  
> *Version 1.0 • 14 November 2026 • Web • Mobile • API • Database*

![Brand](https://img.shields.io/badge/Sofiya%20Bangles-Contemporary%20Jewellery-E8436E?style=for-the-badge)
![Monorepo](https://img.shields.io/badge/Monorepo-pnpm%20Workspaces-3ECF8E?style=for-the-badge)
![Design System](https://img.shields.io/badge/Design%20System-Canonical%20Tokens-D4AF37?style=for-the-badge)
![Database](https://img.shields.io/badge/Database-Supabase%20PostgreSQL-2563EB?style=for-the-badge)

---

## 🌟 Welcome to the Documentation Portal

This documentation suite provides a 360-degree blueprint of the **Sofiya Bangles** platform. Whether you are a full-stack engineer, mobile specialist, QA tester, business stakeholder, or an AI coding agent, this hub contains the precise specifications, UML diagrams, API contracts, and design tokens needed to build, test, and scale the application.

```mermaid
graph TD
    Hub["📚 Documentation Hub<br/>(docs/README.md)"]
    
    Hub --> Biz["💼 Business & Requirements"]
    Biz --> BRD["📄 Business Requirements (BRD)<br/>docs/business-requirements.md"]
    Biz --> FRS["📋 Functional Requirements (FRS)<br/>docs/functional-requirements.md"]
    
    Hub --> Design["🎨 Design & UI Tokens"]
    Design --> DGuide["🌸 Brand & UI Theme Guidelines<br/>docs/design.md"]
    
    Hub --> Arch["🏗️ Architecture & Workflows"]
    Arch --> TRD["📐 Solution Architecture (TRD)<br/>docs/architecture/solution-architecture.md"]
    Arch --> Workflows["🔄 Visual Workflows & UML Diagrams<br/>docs/architecture/workflows.md"]
    
    Hub --> Tech["💻 Technical Specifications"]
    Tech --> DBDD["🗄️ Database Design (DBDD)<br/>docs/database/database-design.md"]
    Tech --> API["🌐 API Specification & Endpoints<br/>docs/api/api-specification.md"]
    Tech --> Sec["🔒 Security & Compliance<br/>docs/security/security-and-compliance.md"]
    Tech --> Dev["🚀 Developer & AI Prompting Guide<br/>docs/developer-guide.md"]
```

---

## 🧭 Who Are You? (Role-Based Reading Paths)

Choose your role below to jump directly to the documentation most critical for your work:

### 👑 Product Managers & Business Owners
- Start with **[Business Requirements & Concept (BRD)](./business-requirements.md)** to understand the multi-store model, customer value proposition, and the **30% Admin / 70% Seller** profit distribution.
- Review **[Functional Requirements Specification (FRS)](./functional-requirements.md)** for detailed feature lists and acceptance criteria.
- Walk through **[Visual Workflows & UML Diagrams](./architecture/workflows.md)** to inspect customer journeys and order states.

### 🎨 UI/UX Designers & Frontend Developers (Web & Mobile)
- Follow **[Brand Colours & UI Theme Guidelines](./design.md)** for our canonical Sofiya Rose, Bangle Gold, Sapphire Blue, and Terracotta design tokens, typography rules, and WCAG 2.2 AA accessibility gates.
- Consult **[Visual Workflows](./architecture/workflows.md)** for screen-by-screen customer and seller UI journeys.
- Use **[Developer & AI Prompting Guide](./developer-guide.md)** for ready-to-use prompt templates to scaffold React and React Native components.

### 🛠️ Backend, Database & Cloud Engineers
- Deep-dive into **[Database Design Document (DBDD)](./database/database-design.md)** for the complete PostgreSQL relational schema, DDL starter, row-level locking, and Supabase RLS policies.
- Check **[Solution Architecture (TRD)](./architecture/solution-architecture.md)** for monorepo patterns, request pipelines, and non-functional targets.
- Implement endpoints according to **[REST API Specification](./api/api-specification.md)** with standardized JSON response envelopes.
- Secure tenant isolation using **[Security Architecture & Compliance](./security/security-and-compliance.md)**.

### 🧪 QA & Test Automation Engineers
- Verify edge cases and concurrency tests in **[Functional Requirements (FRS)](./functional-requirements.md#20-acceptance-criteria-and-end-to-end-scenarios)**.
- Validate zero-negative-stock and atomic transaction rollback in **[Database Design](./database/database-design.md#5-atomic-sale--stock-confirmation-plpgsql-function)**.

### 🤖 AI Coding Assistants (Google Antigravity, Cursor, Claude)
- Read **[Developer & AI Prompting Guide](./developer-guide.md)** for pre-engineered context injection prompts, coding invariants, and template patterns.

---

## 📑 Complete Document Directory

| Document | File Path | Scope & Highlights |
| :--- | :--- | :--- |
| **🎨 Brand & UI Theme** | [`docs/design.md`](./design.md) | Sofiya Rose (`#E8436E`), Bangle Gold (`#D4AF37`), Terracotta (`#C25B3E`), typography ramp, spacing, components. |
| **🔄 Visual Workflows** | [`docs/architecture/workflows.md`](./architecture/workflows.md) | **Includes all 4 visual diagrams**: Onboarding (6.1), Product creation (6.2), WhatsApp discovery (6.3), Atomic sale (6.4), Earnings (6.5). |
| **💼 Business Requirements**| [`docs/business-requirements.md`](./business-requirements.md) | Problem statement, multi-tenant marketplace model, 30/70 profit split formula, WhatsApp commerce flow. |
| **📋 Functional Requirements**| [`docs/functional-requirements.md`](./functional-requirements.md) | Complete FR catalogue (`FR-AUTH`, `FR-SELL`, `FR-PROD`, `FR-PRICE`, `FR-SALE`, `FR-INV`, etc.) with priorities. |
| **🏗️ Solution Architecture** | [`docs/architecture/solution-architecture.md`](./architecture/solution-architecture.md)| Monorepo design, Next.js + React Native Expo + Express + Supabase, request lifecycle, performance targets. |
| **🗄️ Database Design** | [`docs/database/database-design.md`](./database/database-design.md) | Supabase PostgreSQL schema, Mermaid ERD, DDL starter, RLS security policies, atomic transaction procedures. |
| **🌐 API Specification** | [`docs/api/api-specification.md`](./api/api-specification.md) | REST API conventions (`/api/v1`), standard JSON envelopes, error codes, endpoint tables, sample payloads. |
| **🔒 Security & Compliance** | [`docs/security/security-and-compliance.md`](./security/security-and-compliance.md)| Zero-trust threat model, tenant isolation (Anti-IDOR), secrets protection, immutable audit trails. |
| **🚀 Developer & AI Guide** | [`docs/developer-guide.md`](./developer-guide.md) | Local setup in 1 minute, golden architectural invariants, master AI prompting templates for fast feature delivery. |

---

## 🗺️ Master Engineering Roadmap & Implementation Guides (`docs/roadmap/`)

| Guide / Deliverable | File Path | Scope & Focus |
| :--- | :--- | :--- |
| **🔍 Phase 1: Project Analysis** | [`docs/roadmap/PROJECT_ANALYSIS.md`](./roadmap/PROJECT_ANALYSIS.md) | Repository scan, requirements validation, gaps & risks, invariants. |
| **🏗️ Phase 2: System Architecture** | [`docs/roadmap/SYSTEM_ARCHITECTURE.md`](./roadmap/SYSTEM_ARCHITECTURE.md) | 4-layer modular monolith, multi-tenancy, edge & cloud topology. |
| **⚖️ Architecture Decisions (ADRs)**| [`docs/roadmap/ARCHITECTURE_DECISIONS.md`](./roadmap/ARCHITECTURE_DECISIONS.md)| 10 core architectural decisions (Monorepo, Supabase, Row Locks, etc.). |
| **🗺️ Module Dependency Map** | [`docs/roadmap/MODULE_DEPENDENCY_MAP.md`](./roadmap/MODULE_DEPENDENCY_MAP.md) | Strict topological build order from Module 01 to Module 14. |
| **📅 2-Month Master Roadmap** | [`docs/roadmap/DEVELOPMENT_ROADMAP.md`](./roadmap/DEVELOPMENT_ROADMAP.md) | 8-week strategic progression: Foundations -> Commerce -> Staging -> Cloud. |
| **🏃 8-Week Sprint Plan** | [`docs/roadmap/SPRINT_PLAN.md`](./roadmap/SPRINT_PLAN.md) | Day-by-day tasks, commands, deliverables, and test criteria for Sprints 0–7. |
| **🛠️ Infrastructure Roadmap** | [`docs/roadmap/INFRASTRUCTURE_ROADMAP.md`](./roadmap/INFRASTRUCTURE_ROADMAP.md)| 8 hands-on stages from local machine to production cloud. |
| **🌐 Networking Fundamentals** | [`docs/roadmap/NETWORKING_GUIDE.md`](./roadmap/NETWORKING_GUIDE.md) | Ports, IP spaces, DNS, TLS, TCP/UDP, CORS, and diagnostics. |
| **💻 Local Development Setup** | [`docs/roadmap/LOCAL_DEVELOPMENT_GUIDE.md`](./roadmap/LOCAL_DEVELOPMENT_GUIDE.md)| Node 22, pnpm workspaces, Git branching, Zod environment validation. |
| **🐳 Docker & Containerization** | [`docs/roadmap/DOCKER_GUIDE.md`](./roadmap/DOCKER_GUIDE.md) | Multi-stage Dockerfile, Docker Compose, bridge networks, healthchecks. |
| **🗄️ PostgreSQL & Database Guide**| [`docs/roadmap/DATABASE_GUIDE.md`](./roadmap/DATABASE_GUIDE.md) | PgBouncer pooling, Supabase migrations, row locking (`FOR UPDATE`), backups. |
| **🚀 CI/CD Automation (GitHub)** | [`docs/roadmap/CI_CD_GUIDE.md`](./roadmap/CI_CD_GUIDE.md) | Automated linting, typechecks, Vitest testing, Docker build pipeline. |
| **🧪 Staging Environment Guide** | [`docs/roadmap/STAGING_DEPLOYMENT_GUIDE.md`](./roadmap/STAGING_DEPLOYMENT_GUIDE.md)| Staging VM setup, Let's Encrypt TLS, automated zero-downtime deploy. |
| **🚀 Production Hardening Guide** | [`docs/roadmap/PRODUCTION_DEPLOYMENT_GUIDE.md`](./roadmap/PRODUCTION_DEPLOYMENT_GUIDE.md)| Hardened Nginx, rate limiting, Sentry, uptime alerts, disaster recovery. |
| **🔒 Security Implementation Plan**| [`docs/roadmap/SECURITY_IMPLEMENTATION_PLAN.md`](./roadmap/SECURITY_IMPLEMENTATION_PLAN.md)| Anti-IDOR middleware, RLS policies, immutable audit logs, secrets hygiene. |
| **📈 Scalability Strategy** | [`docs/roadmap/SCALABILITY_STRATEGY.md`](./roadmap/SCALABILITY_STRATEGY.md)| Evolutionary scaling (1K -> 10K -> 100K users), Redis cache, index tuning. |
| **✅ Module Completion Checklist**| [`docs/roadmap/MODULE_IMPLEMENTATION_CHECKLIST.md`](./roadmap/MODULE_IMPLEMENTATION_CHECKLIST.md)| Definition of Done (DoD) verification gates for all 14 modules. |
| **🩺 Troubleshooting & Diagnostics**| [`docs/roadmap/TROUBLESHOOTING_GUIDE.md`](./roadmap/TROUBLESHOOTING_GUIDE.md)| Solutions for EADDRINUSE, Docker issues, Android loopback, and CORS errors. |
| **📊 Living Progress Tracker** | [`DEVELOPMENT_PROGRESS.md`](../DEVELOPMENT_PROGRESS.md) | Real-time status of active sprints, completed modules, and next actions. |

---

## 🎨 Core Brand Palette at a Glance

| Color Name | Hex Code | Swatch | Intended Role |
| :--- | :---: | :---: | :--- |
| **Sofiya Rose 500** | `#E8436E` | 🌹 | **Primary Brand CTA**, active tabs, brand buttons |
| **Sofiya Rose 600** | `#CC3366` | 🍷 | Button hover state, primary gradient stop |
| **Bangle Gold** | `#D4AF37` | ✨ | **Jewellery accent only**: rating stars, bridal tags |
| **Sapphire Blue** | `#2563EB` | 🔷 | Admin dashboard metrics, operational links, data charts |
| **Terracotta** | `#C25B3E` | 🏷️ | Dedicated customer product price tags |
| **Surface Neutral** | `#FAFAFA` | 🏛️ | Soft, clean gallery canvas for product photography |

---

## 🖼️ Architectural Workflow Previews

The platform features 5 core end-to-end workflows fully specified with sequence diagrams, swimlanes, and user journeys in **[`docs/architecture/workflows.md`](./architecture/workflows.md)**:

1. **Workflow 6.1 — Store Registration & Seller Onboarding**  
   *Super Admin reviews and activates physical stores; Store Owners invite sellers with role-based scoping.*
2. **Workflow 6.2 — Seller Adds a Product with Variants & Pricing**  
   *Sellers create rich listings with multiple size variants (2.4, 2.6, 2.8), wholesale cost, discounts, and images.*
3. **Workflow 6.3 — Customer Discovers & Enquires via WhatsApp**  
   *Customers browse live availability and launch WhatsApp with a prefilled, structured enquiry directly to the owning store.*
4. **Workflow 6.4 — Seller Confirms & Records a Sale**  
   *Seller records confirmed sale; database atomically deducts stock, writes the movement ledger, and locks profit splits.*
5. **Workflow 6.5 — View Earnings, Profit Allocation & Store Performance**  
   *Sellers view store-scoped 70% earnings; Super Admins view cross-store 30% platform margin and turnover.*
