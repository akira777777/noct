# Noct

Telegram bot + Mini App catalog + USDT TRC20 payment gateway scaffold.

## What is implemented

- Fastify backend with:
  - catalog endpoints
  - Telegram Mini App auth validation
  - order draft creation
  - payment observation ingestion
  - support relay APIs
  - admin/internal notification endpoints
- grammY bot with:
  - `/start`
  - `/status`
  - `/support`
  - admin `/tickets`
  - admin `/reply <threadId> <message>`
  - notification polling for order/support updates
- React Mini App with:
  - catalog browsing
  - order creation
  - payment instruction view
  - order status list
  - product suggestion form
- TRON watcher process that polls TRONGrid for inbound USDT TRC20 transfers
- Prisma schema that captures the production data model
- Vitest coverage for Telegram init-data verification and payment-state handling

## Current runtime model

- The live runtime uses an in-memory store for fast local bring-up and testability.
- The Prisma schema defines the production persistence contract but is not wired into the runtime yet.
- Deposit address allocation uses a configured address pool if `TRON_DEPOSIT_ADDRESS_POOL` is provided.
- Without a real address pool, the backend emits deterministic `MOCKTRON_*` addresses for local development.

## Required environment

Copy `.env.example` to `.env` and set:

- `TELEGRAM_BOT_TOKEN`
- `INTERNAL_API_KEY`
- `TELEGRAM_MINI_APP_URL`
- `TELEGRAM_BOT_USERNAME`
- `ADMIN_CHAT_IDS`
- optionally `TRON_DEPOSIT_ADDRESS_POOL`
- optionally `DATABASE_URL` for Prisma workflows

## Run locally

Install dependencies:

```bash
pnpm install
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

## Next production steps

- Replace the in-memory store with Prisma repositories
- Move support/admin workflows into a proper internal dashboard
- Integrate a secure deposit-address source instead of mock allocation
- Add webhook delivery or queue-based notifications instead of polling
- Add RBAC, rate limiting, and persistent audit retention
