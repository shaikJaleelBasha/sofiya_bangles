# 🛠️ Phase 3: Infrastructure Learning & Implementation Roadmap

> **Document ID:** `SOFIYA-INFRA-007`  
> **Approach:** 8 Hands-on Stages • Learn by Building Locally First • Progressive Promotion to Cloud

---

## 🧭 Infrastructure Learning Progression

```mermaid
flowchart TD
    S1["Stage 1: Local Development Environment<br/>Node 22, Git, pnpm workspaces, environment variables"]
    S2["Stage 2: Networking Fundamentals<br/>Ports, IP addressing, DNS, HTTP/HTTPS, localhost, CORS"]
    S3["Stage 3: Docker & Containerization<br/>Dockerfiles, multi-stage builds, images, volumes, Compose"]
    S4["Stage 4: Local Application Infrastructure<br/>API, PostgreSQL, Redis, Nginx reverse proxy orchestration"]
    S5["Stage 5: Database Infrastructure & Reliability<br/>Supabase, connection pooling, migrations, backups"]
    S6["Stage 6: CI/CD Pipeline Automation<br/>GitHub Actions, lint, test, container build, security scan"]
    S7["Stage 7: Staging Environment Deployment<br/>Preview environment, domain setup, staging secrets"]
    S8["Stage 8: Production Cloud Infrastructure<br/>Hardened Nginx, SSL certificates, monitoring, scaling"]

    S1 --> S2 --> S3 --> S4 --> S5 --> S6 --> S7 --> S8
```

---

## 🛠️ The 8 Infrastructure Stages Detailed

### 📍 Stage 1: Development Environment Fundamentals
- **Concepts Taught:** Operating system process models, terminal shells (Bash/PowerShell), Git version control workflows, Node.js 22 runtime architecture, package managers (`pnpm` vs `npm`/`yarn`), environment variable isolation.
- **Hands-on Implementation:**
  - Standardize shell environment.
  - Configure `.env.example` and load variables safely using `dotenv` and `zod`.
  - Enforce package pinning and workspace symlinks via `pnpm-workspace.yaml`.

### 📍 Stage 2: Networking Fundamentals from First Principles
- **Concepts Taught:** TCP/IP stack, private IPv4 address spaces (`127.0.0.1`, `192.168.x.x`, `10.x.x.x`), port multiplexing (Port 80, 443, 3000, 5000, 5432), DNS resolution (`localhost` -> `127.0.0.1`), HTTP request/response headers, Cross-Origin Resource Sharing (CORS).
- **Hands-on Implementation:**
  - Inspect active sockets using `netstat` and `curl`.
  - Configure CORS middleware on Express with strict origins.
  - Resolve network communication between Web browser, Mobile emulator, and API.

### 📍 Stage 3: Docker & Containerization Architecture
- **Concepts Taught:** Virtual machines vs Linux containers, Linux kernel namespaces & cgroups, Docker daemon architecture, layered image filesystems, multi-stage builds, container networking (bridge networks), persistent volumes.
- **Hands-on Implementation:**
  - Create a production-grade multi-stage `Dockerfile` for the Node.js API.
  - Reduce container image size from 1.2GB to under 180MB using `node:22-alpine`.
  - Configure `.dockerignore` to prevent leaking `node_modules` and local `.env` files.

### 📍 Stage 4: Local Application Infrastructure Orchestration
- **Concepts Taught:** Docker Compose service coordination, inter-container DNS discovery (`http://api:5000`), persistent host volumes, container startup order (`depends_on`), container health checking.
- **Hands-on Implementation:**
  - Build a multi-service `docker-compose.yml` containing:
    1. `api`: Node.js Express backend.
    2. `postgres`: PostgreSQL database.
    3. `redis`: In-memory cache.
    4. `nginx`: Local reverse proxy.
  - Implement automated restart policies (`restart: unless-stopped`).

### 📍 Stage 5: Database Infrastructure & High Availability
- **Concepts Taught:** PostgreSQL process architecture, write-ahead logging (WAL), connection limits, connection pooling architectures (Session vs Transaction pooling with PgBouncer), schema migration versioning, automated snapshots.
- **Hands-on Implementation:**
  - Configure Supabase local development stack.
  - Connect API to PgBouncer connection pooler on Port 6543.
  - Write an automated bash/powershell backup script dumping database state via `pg_dump`.

### 📍 Stage 6: CI/CD Pipeline Automation
- **Concepts Taught:** Continuous Integration principles, GitHub Actions runner architecture, secrets masking, matrix testing, automated linting/typechecking, container registry pushes (GitHub Packages / Docker Hub), semantic versioning.
- **Hands-on Implementation:**
  - Write `.github/workflows/ci.yml` running on every Pull Request.
  - Gate merges on 100% passing tests and clean type checks.

### 📍 Stage 7: Staging Environment Infrastructure
- **Concepts Taught:** Environment parity (Dev vs Staging vs Prod), DNS A-records, subdomains (`api-staging.sofiya.app`), cloud VM provisioning (Ubuntu 24.04 LTS), firewall rules (UFW), zero-downtime deployment strategies.
- **Hands-on Implementation:**
  - Provision a staging cloud instance.
  - Configure SSH key-based access and disable root password login.
  - Deploy application stack using Docker Compose and automate pull-and-restart scripts.

### 📍 Stage 8: Production Hardening, Monitoring & Scaling
- **Concepts Taught:** Production security hardening, TLS/SSL termination with Let's Encrypt / Certbot, rate limiting against DDoS, centralized log aggregation (Grafana Loki / Papertrail), metrics monitoring (Prometheus / Datadog), horizontal container scaling.
- **Hands-on Implementation:**
  - Configure production Nginx reverse proxy with HTTP/2 and modern SSL ciphers.
  - Configure daily offsite database backup rotation to S3/Cloud Storage.
  - Establish automated alerts for 5xx errors and database connection saturation.
