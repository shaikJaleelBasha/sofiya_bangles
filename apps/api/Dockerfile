# ==============================================================================
# STAGE 1: Workspace Dependency Resolver & TypeScript Builder
# ==============================================================================
FROM node:24-alpine AS builder
WORKDIR /app

RUN corepack enable && corepack prepare pnpm@12.18.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared-types/package.json* ./packages/shared-types/
COPY packages/validation/package.json* ./packages/validation/

RUN pnpm install --frozen-lockfile

COPY apps/api ./apps/api
COPY packages ./packages

RUN pnpm --filter api build

# ==============================================================================
# STAGE 2: Development Stage (Hot Reload + Pretty Console Logs)
# ==============================================================================
FROM builder AS dev
WORKDIR /app/apps/api

ENV NODE_ENV=development
ENV API_PORT=5000

EXPOSE 5000
CMD ["pnpm", "dev"]

# ==============================================================================
# STAGE 3: Production / Staging Lightweight Runner
# ==============================================================================
FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV API_PORT=5000

RUN apk add --no-cache curl \
  && corepack enable \
  && corepack prepare pnpm@12.18.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared-types/package.json* ./packages/shared-types/
COPY packages/validation/package.json* ./packages/validation/

RUN pnpm install --prod --frozen-lockfile

COPY --from=builder /app/apps/api/dist ./apps/api/dist

RUN chown -R node:node /app
USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -fsS http://127.0.0.1:5000/api/v1/health || exit 1

CMD ["node", "apps/api/dist/server.js"]
