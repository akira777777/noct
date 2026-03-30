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
