# 💻 Local Development Environment & Workstation Guide

> **Document ID:** `SOFIYA-DEV-009`  
> **Topic:** Workstation Setup • Toolchain Standards • Daily Developer Workflows  
> **Prerequisites:** Clean Machine running Windows 10/11, macOS, or Linux (Ubuntu 22.04+)

---

## 🛠️ 1. Software Prerequisites & Runtimes

Before writing code, verify that your machine has the exact required runtime versions:

| Software | Minimum Version | Installation / Verification Command |
| :--- | :---: | :--- |
| **Node.js** | `>= 22.0.0 LTS` | `node -v` |
| **pnpm** | `12.18.0` | `pnpm -v` (enabled via Corepack) |
| **Git** | `>= 2.40.0` | `git -v` |
| **Docker Desktop**| `>= 4.25.0` | `docker --version && docker compose version` |
| **VS Code** | Latest Stable | `code -v` |

---

## 🚀 2. Step-by-Step Toolchain Setup

### Step 1: Enable Corepack & Activate pnpm
Node.js ships with **Corepack**, a zero-install tool that automatically manages package managers without global npm installs:

```powershell
# Run in your terminal as Administrator / standard user
corepack enable
corepack prepare pnpm@12.18.0 --activate

# Verify pnpm resolves to 12.18.0
pnpm -v
```

### Why pnpm?
Unlike `npm` which copies 500MB of `node_modules` into every single project on your hard drive, `pnpm` uses a **global content-addressable store**. Packages are downloaded once to `~/.pnpm-store` and hard-linked into projects, saving gigabytes of disk space and slashing installation times by 80%.

---

## 🌿 3. Git Version Control & Branching Strategy

We follow the standard **Trunk-Based / Feature-Branch Workflow**:

```mermaid
gitGraph
    commit id: "Initial Commit"
    branch feat/auth-middleware
    checkout feat/auth-middleware
    commit id: "Add JWT verify"
    commit id: "Add RBAC checks"
    checkout main
    merge feat/auth-middleware id: "Merge PR #1"
    branch feat/product-variants
    checkout feat/product-variants
    commit id: "Add variant model"
    checkout main
    merge feat/product-variants id: "Merge PR #2"
```

### Branch Naming Conventions:
- `feat/<module-name>`: New feature (e.g., `feat/atomic-sales-engine`)
- `fix/<defect-name>`: Bug fix (e.g., `fix/negative-stock-race-condition`)
- `infra/<component>`: Infrastructure or tooling (e.g., `infra/docker-compose-setup`)
- `docs/<topic>`: Documentation updates (e.g., `docs/api-contracts`)

### Daily Git Commands:
```bash
# Check modified files
git status

# Create and switch to a new feature branch
git checkout -b feat/module-01-monorepo-foundation

# Stage specific changes
git add apps/api/src/server.ts

# Commit with a clean conventional commit message
git commit -m "feat(api): initialize express server on port 5000"

# Pull latest changes from main with rebase to keep history linear
git checkout main
git pull --rebase origin main
```

---

## ⚙️ 4. Environment Variables Management

Secrets and environment configurations are separated from source code using `.env` files:

```bash
# 1. Copy the template to create your local environment file
cp .env.example .env

# 2. Never commit .env to GitHub!
# Check that .env is listed inside .gitignore:
cat .gitignore | grep ".env"
```

### Server-Side Environment Validation with Zod:
In `apps/api/src/config/environment.ts`, we validate that all required environment variables exist at application startup:
```typescript
import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  DATABASE_URL: z.string().url(),
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  WEB_URL: z.string().url().default('http://localhost:3000'),
});

export const env = envSchema.parse(process.env);
```
*If a required variable is missing or malformed, the API immediately throws a descriptive error and halts before accepting any HTTP requests.*

---

## 🏃 5. Daily Development Workflow Loop

1. **Pull Latest Changes:**  
   `git pull origin main`
2. **Install Workspace Dependencies:**  
   `pnpm install`
3. **Start Local Services:**  
   - Terminal 1 (API Server): `pnpm dev:api`
   - Terminal 2 (Next.js Web): `pnpm dev:web`
   - Terminal 3 (React Native Metro): `pnpm dev:mobile`
4. **Run Automated Tests:**  
   `pnpm --filter api test`
5. **Run TypeScript Verification:**  
   `pnpm typecheck`
6. **Commit & Push:**  
   Create branch, commit cleanly, open Pull Request.
