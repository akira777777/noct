import Fastify from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { getStore } from "./domain/store.js";
import { env } from "./config.js";
import { catalogRoutes } from "./modules/catalog/routes.js";
import { orderRoutes } from "./modules/orders/routes.js";
import { supportRoutes } from "./modules/support/routes.js";
import { adminRoutes } from "./modules/admin/routes.js";
import { resolveTelegramUser } from "./modules/auth/telegram.js";
import { getPrisma } from "./lib/prisma.js";

declare module "fastify" {
  interface FastifyInstance {
    store: ReturnType<typeof getStore>;
  }
}

export const buildApp = async () => {
  const app = Fastify({
    logger: true
  });

  app.decorate("store", getStore());
  await app.store.syncProducts([
    {
      id: "prod_cold_wallet",
      slug: "cold-wallet-bundle",
      title: "Cold Wallet Bundle",
      description: "Offline wallet pack with backup accessories and setup support.",
      priceUsd: 149,
      isActive: true,
      inventoryMode: "tracked",
      stockAvailable: 12,
      tags: ["security", "hardware"]
    },
    {
      id: "prod_proxy_router",
      slug: "private-router",
      title: "Private Router",
      description: "Preconfigured router kit for segmented network deployments.",
      priceUsd: 229,
      isActive: true,
      inventoryMode: "manual",
      stockAvailable: null,
      tags: ["network", "privacy"]
    },
    {
      id: "prod_vpn_slot",
      slug: "enterprise-vpn-slot",
      title: "Managed VPN Slot",
      description: "Managed access slot with onboarding and support workflow.",
      priceUsd: 59,
      isActive: true,
      inventoryMode: "unlimited",
      stockAvailable: null,
      tags: ["subscription", "support"]
    }
  ]);
  await app.store.syncAdminUsers(env.adminChatIds);
  await app.store.syncDepositAddresses(env.tronDepositAddressPool);
  await app.register(cors, {
    origin: true
  });
  await app.register(rateLimit, {
    max: 120,
    timeWindow: "1 minute",
    skipOnError: true
  });

  app.get("/health", async () => ({
    ok: true,
    timestamp: new Date().toISOString()
  }));

  app.get("/ready", async (_request, reply) => {
    try {
      await getPrisma().$queryRaw`SELECT 1`;
      return { ok: true };
    } catch (error) {
      reply.code(503);
      return {
        ok: false,
        message: error instanceof Error ? error.message : "Database not ready."
      };
    }
  });

  app.post("/session/telegram", async (request, reply) => {
    try {
      const user = resolveTelegramUser(request);
      return {
        user: await app.store.ensureUser(user)
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  await app.register(catalogRoutes, { prefix: "/catalog" });
  await app.register(orderRoutes, { prefix: "/api" });
  await app.register(supportRoutes, { prefix: "/api" });
  await app.register(adminRoutes, { prefix: "/api" });

  return app;
};
