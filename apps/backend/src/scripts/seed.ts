import { env } from "../config.js";
import { getPrisma } from "../lib/prisma.js";

const prisma = getPrisma();

const products = [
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
];

const main = async () => {
  for (const product of products) {
    await prisma.product.upsert({
      where: { id: product.id },
      update: product,
      create: product
    });
  }

  for (const telegramUserId of env.adminChatIds) {
    const user = await prisma.user.upsert({
      where: { telegramUserId },
      update: {},
      create: { telegramUserId }
    });

    await prisma.adminUser.upsert({
      where: { telegramUserId },
      update: { userId: user.id, isActive: true },
      create: {
        userId: user.id,
        telegramUserId,
        displayName: telegramUserId,
        isActive: true
      }
    });
  }

  for (const address of env.tronDepositAddressPool) {
    await prisma.depositAddress.upsert({
      where: { address },
      update: { state: "available", retiredAt: null },
      create: { address, state: "available" }
    });
  }
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
