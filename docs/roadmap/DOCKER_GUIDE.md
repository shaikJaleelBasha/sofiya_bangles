# 🐳 Docker Infrastructure & Containerization Handbook

> **Document ID:** `SOFIYA-DOCKER-010`  
> **Topic:** Multi-Stage Builds • Docker Compose • Container Networking • Healthchecks  
> **Target:** Local Development, CI Testing, Staging & Production Container Deployment

---

## 🧭 1. Container Mental Model

A **container** is an isolated user-space environment running on the host Linux kernel. Unlike Virtual Machines (which package an entire guest operating system, virtual RAM, and virtual BIOS), containers share the host kernel via **Linux namespaces** (PID, NET, MNT) and **cgroups** (CPU/RAM limits).

```mermaid
graph TD
    subgraph TraditionalVM["Virtual Machine (Heavy, ~4GB)"]
        GuestOS["Guest Operating System (Ubuntu/Debian)"]
        VRAM["Virtual Hardware & Hypervisor"]
        App1["Application Process"]
        VRAM --> GuestOS --> App1
    end

    subgraph DockerContainer["Docker Container (Lightweight, ~150MB)"]
        HostKernel["Host Kernel (Shared Linux Engine)"]
        ContainerNS["Namespace & cgroups Isolation"]
        App2["Application Process"]
        HostKernel --> ContainerNS --> App2
    end
```

---

## 📦 2. Multi-Stage Production Dockerfile (`apps/api/Dockerfile`)

Multi-stage builds allow us to compile TypeScript code using heavy development tools, then copy **only the compiled JavaScript and production dependencies** into the final lightweight runner image.

```dockerfile
# ==============================================================================
# STAGE 1: Dependency Cacher & TypeScript Builder
# ==============================================================================
FROM node:22-alpine AS builder

WORKDIR /app

# Enable pnpm via Corepack
RUN corepack enable && corepack prepare pnpm@12.18.0 --activate

# Copy root manifest and workspace configuration
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared-types/package.json* ./packages/shared-types/
COPY packages/validation/package.json* ./packages/validation/

# Install all dependencies (including devDependencies for TypeScript compiler)
RUN pnpm install --frozen-lockfile

# Copy source code
COPY apps/api ./apps/api
COPY packages ./packages

# Compile TypeScript to JavaScript in apps/api/dist
RUN pnpm --filter api build

# ==============================================================================
# STAGE 2: Production Lightweight Runner
# ==============================================================================
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

# Install curl for Docker health checks
RUN apk add --no-cache curl

# Enable pnpm in runner
RUN corepack enable && corepack prepare pnpm@12.18.0 --activate

# Copy only production dependencies and compiled artifacts
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared-types/package.json* ./packages/shared-types/
COPY packages/validation/package.json* ./packages/validation/

RUN pnpm install --prod --frozen-lockfile

# Copy compiled JavaScript from builder stage
COPY --from=builder /app/apps/api/dist ./apps/api/dist

# Security Hardening: Never run containers as root!
USER node

EXPOSE 5000

# Health check to monitor container responsiveness
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -f http://localhost:5000/api/v1/health || exit 1

CMD ["node", "apps/api/dist/server.js"]
```

---

## 🛠️ 3. Multi-Container Orchestration (`docker-compose.yml`)

The root `docker-compose.yml` ties the entire backend infrastructure together with persistent volumes and bridge networks:

```yaml
version: '3.8'

services:
  # ----------------------------------------------------------------------------
  # 1. API Application Service
  # ----------------------------------------------------------------------------
  api:
    build:
      context: .
      dockerfile: apps/api/Dockerfile
    container_name: sofiya_api
    restart: unless-stopped
    ports:
      - "5000:5000"
    environment:
      - NODE_ENV=development
      - PORT=5000
      - DATABASE_URL=postgresql://postgres:postgres@postgres:5432/sofiya_db
      - REDIS_URL=redis://redis:6379
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      - sofiya_network

  # ----------------------------------------------------------------------------
  # 2. PostgreSQL Relational Database Service
  # ----------------------------------------------------------------------------
  postgres:
    image: postgres:15-alpine
    container_name: sofiya_postgres
    restart: unless-stopped
    ports:
      - "5432:5432"
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgrespassword
      POSTGRES_DB: sofiya_db
    volumes:
      - sofiya_postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 5s
      retries: 5
    networks:
      - sofiya_network

  # ----------------------------------------------------------------------------
  # 3. Redis In-Memory Cache Service
  # ----------------------------------------------------------------------------
  redis:
    image: redis:7-alpine
    container_name: sofiya_redis
    restart: unless-stopped
    ports:
      - "6379:6379"
    volumes:
      - sofiya_redis_data:/data
    networks:
      - sofiya_network

# ------------------------------------------------------------------------------
# Persistent Volumes & Private Bridge Networks
# ------------------------------------------------------------------------------
volumes:
  sofiya_postgres_data:
  sofiya_redis_data:

networks:
  sofiya_network:
    driver: bridge
```

---

## 💻 4. Docker CLI Mastery Commands

```bash
# 1. Build and start all services in the background (detached mode)
docker compose up --build -d

# 2. View running containers, status, and port bindings
docker compose ps

# 3. Stream live logs from all containers (or specific container)
docker compose logs -f api

# 4. Execute a command inside a running container (e.g. psql shell)
docker compose exec postgres psql -U postgres -d sofiya_db

# 5. Stop all services without deleting data
docker compose stop

# 6. Stop all services and clean up volumes (CAUTION: wipes database)
docker compose down -v
```
