# 🚀 CI/CD Pipeline Automation Guide (GitHub Actions)

> **Document ID:** `SOFIYA-CICD-012`  
> **Topic:** Automated Testing • Static Analysis • Container Artifacts • Continuous Delivery  
> **Platform:** GitHub Actions & Docker Registry

---

## 🧭 1. Continuous Integration & Delivery Pipeline

The CI/CD pipeline ensures that no buggy code or broken migrations ever reach staging or production environments. Every pull request triggers an automated battery of quality checks.

```mermaid
flowchart LR
    PR["Developer Opens PR<br/>feat/atomic-sales"] --> Lint["1. Lint & Format<br/>ESLint / Prettier"]
    Lint --> TypeCheck["2. TypeScript Typecheck<br/>tsc --noEmit"]
    TypeCheck --> Tests["3. Automated Tests<br/>Vitest + Ephemeral DB"]
    Tests --> Build["4. Multi-Stage Docker Build<br/>Verify container compiles"]
    Build --> Merge["5. Merge to main<br/>All checks GREEN"]
    Merge --> DeployStaging["6. Deploy to Staging<br/>Auto-deploy Preview"]
```

---

## 📄 2. Complete GitHub Actions Workflow (`.github/workflows/ci.yml`)

```yaml
name: Sofiya Bangles CI/CD Pipeline

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]

jobs:
  # ============================================================================
  # JOB 1: Static Code Quality & TypeScript Verification
  # ============================================================================
  code-quality:
    name: Lint & Typecheck
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Source Code
        uses: actions/checkout@v4

      - name: Setup Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Setup pnpm
        uses: pnpm/action-setup@v3
        with:
          version: 12.18.0
          run_install: false

      - name: Get pnpm store directory
        shell: bash
        run: echo "STORE_PATH=$(pnpm store path --silent)" >> $GITHUB_ENV

      - name: Setup pnpm cache
        uses: actions/cache@v4
        with:
          path: ${{ env.STORE_PATH }}
          key: ${{ runner.os }}-pnpm-store-${{ hashFiles('**/pnpm-lock.yaml') }}
          restore-keys: |
            ${{ runner.os }}-pnpm-store-

      - name: Install Monorepo Dependencies
        run: pnpm install --frozen-lockfile

      - name: Run ESLint
        run: pnpm lint

      - name: Run TypeScript Compiler Checks
        run: pnpm typecheck

  # ============================================================================
  # JOB 2: Automated Unit & Integration Tests (with PostgreSQL)
  # ============================================================================
  test:
    name: Run Automated Tests
    needs: code-quality
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:15-alpine
        env:
          POSTGRES_USER: postgres
          POSTGRES_PASSWORD: testpassword
          POSTGRES_DB: sofiya_test_db
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5

    steps:
      - name: Checkout Source Code
        uses: actions/checkout@v4

      - name: Setup Node.js 22
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Setup pnpm
        uses: pnpm/action-setup@v3
        with:
          version: 12.18.0

      - name: Install Dependencies
        run: pnpm install --frozen-lockfile

      - name: Run API Tests with Test Database
        env:
          DATABASE_URL: postgresql://postgres:testpassword@localhost:5432/sofiya_test_db
          NODE_ENV: test
        run: pnpm --filter api test

  # ============================================================================
  # JOB 3: Container Build Verification
  # ============================================================================
  docker-build:
    name: Build & Verify Docker Image
    needs: test
    runs-on: ubuntu-latest
    steps:
      - name: Checkout Source Code
        uses: actions/checkout@v4

      - name: Set up Docker Buildx
        uses: actions/setup-buildx-action@v3

      - name: Build API Container Image
        uses: docker/build-push-action@v5
        with:
          context: .
          file: apps/api/Dockerfile
          push: false
          tags: sofiya-api:latest
          cache-from: type=gha
          cache-to: type=gha,mode=max
```
