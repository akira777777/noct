# Noct

Telegram bot + Mini App catalog + USDT TRC20 payment gateway with Prisma-backed persistence, DB-backed worker queue, and admin control plane.

## What is implemented

- Fastify backend with:
  - catalog endpoints
  - Telegram Mini App auth validation
  - order draft creation
  - payment observation ingestion
  - support relay APIs
  - admin/internal notification and queue endpoints
- grammY bot with:
  - `/start`
  - `/status`
  - `/support`
  - admin `/tickets`
  - admin `/reply <threadId> <message>`
  - queue-backed notification delivery
- React Mini App with:
  - catalog browsing
  - order creation
  - payment instruction view
  - order status list
  - product suggestion form
- admin dashboard sections for payment reviews, support, suggestions, address inventory, and audit logs
- TRON watcher worker that consumes DB queue jobs, scans TRONGrid, and reconciles transfers
- Prisma schema, migration SQL, and seed workflow for production persistence
- Vitest coverage for Telegram init-data verification and payment-state handling

## Current runtime model

- The live runtime uses Prisma/PostgreSQL as the source of truth.
- Unit tests still use the in-memory adapter for fast isolated service testing.
- Deposit addresses come from a managed pool in `TRON_DEPOSIT_ADDRESS_POOL`.
- If no pool is configured, order creation requires `TRON_SHARED_STAGING_ADDRESS`; otherwise it is rejected.
- Service-to-service calls use `SERVICE_SHARED_SECRET` when present, with legacy `INTERNAL_API_KEY` fallback for compatibility.

## Required environment

Copy `.env.example` to `.env` and set:

- `TELEGRAM_BOT_TOKEN`
- `DATABASE_URL`
- `SERVICE_SHARED_SECRET`
- `TELEGRAM_MINI_APP_URL`
- `TELEGRAM_BOT_USERNAME`
- `ADMIN_CHAT_IDS`
- `TRON_DEPOSIT_ADDRESS_POOL` for real address inventory
- or `TRON_SHARED_STAGING_ADDRESS` for staging-only shared-address mode

## Run locally

Install dependencies:

```bash
pnpm install
```

Generate Prisma client and apply migrations:

```bash
pnpm --filter @noct/backend prisma:generate
pnpm --filter @noct/backend db:migrate
pnpm --filter @noct/backend db:seed
```

Run everything:

```bash
pnpm dev
```

Or run services separately:

```bash
pnpm dev:api
pnpm dev:bot
pnpm dev:watcher
pnpm dev:miniapp
```

## Verification

```bash
pnpm typecheck
pnpm build
pnpm test
```

## Deploy: Vercel frontend + Neon + external workers

### Target topology

- Vercel serves only the Mini App/admin frontend from the repo root using [`vercel.json`](./vercel.json).
- Neon provides the shared PostgreSQL database via `DATABASE_URL`.
- External compute runs the Fastify API, Telegram bot worker, and TRON watcher worker using the same backend image from [`Dockerfile.backend`](./Dockerfile.backend).

### Vercel project

Set the Vercel project root to this repository root and configure:

- `VITE_API_BASE_URL=https://api.your-domain.tld`
- `VITE_BOT_USERNAME=your_bot_username`
- `VITE_DEV_TELEGRAM_USER_ID` only for preview/dev environments

`vercel.json` builds only `@noct/miniapp` and rewrites all routes to `index.html`, which is suitable for the current single-page Mini App.

### Neon database

Use Neon URLs in this split:

- `DATABASE_URL`: pooled runtime connection string
- `DIRECT_URL`: direct connection string for Prisma migrations and other non-pooled CLI operations

For Neon this usually means the app/runtime goes through the pooled host, while Prisma migrate/seed uses the direct host.

Run once against Neon before starting the runtime:

```bash
pnpm --filter @noct/backend prisma:generate
pnpm --filter @noct/backend db:migrate
pnpm --filter @noct/backend db:seed
```

### External API and workers

Build a single container image:

```bash
docker build -f Dockerfile.backend -t noct-backend .
```

Or run the split runtime locally/in any Docker-capable host with:

```bash
docker compose -f compose.runtime.yml up --build
```

Run three separate services from the same image:

- API: `pnpm --filter @noct/backend start:api`
- Bot worker: `pnpm --filter @noct/backend start:bot`
- Watcher worker: `pnpm --filter @noct/backend start:watcher`

Required shared runtime variables for API, bot, and watcher:

- `DATABASE_URL` pointing to Neon
- `SERVICE_SHARED_SECRET`
- `INTERNAL_API_BASE_URL=https://api.your-domain.tld` for bot and watcher when they run outside the API host
- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_MINI_APP_URL=https://your-vercel-project.vercel.app`
- `TELEGRAM_BOT_USERNAME`
- `ADMIN_CHAT_IDS`
- `TRON_DEPOSIT_ADDRESS_POOL` or staging-only `TRON_SHARED_STAGING_ADDRESS`

The API can keep `INTERNAL_API_BASE_URL` empty when it runs standalone on its own host; bot and watcher should set it explicitly in split deployments so all service-to-service traffic targets the API origin instead of `localhost`.
