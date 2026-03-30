import { randomUUID } from "node:crypto";
import type {
  DepositAddress,
  Notification,
  Order,
  PaymentExceptionReview,
  PaymentObservation,
  Product,
  QueueJob,
  Suggestion,
  SupportThread,
  TelegramUser
} from "@noct/contracts";
import { nowIso } from "../lib/clock.js";
import { env } from "../config.js";
import { getPrisma } from "../lib/prisma.js";
import { createPrismaStore } from "./store-prisma.js";
import type { AuditLogRecord, BackendStore, CreateOrderDraftParams, QueueJobClaimResult, QueueJobCreateInput } from "./types.js";

const seedProducts = (): Product[] => [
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

const buildExpiresAt = (ttlMinutes: number) => new Date(Date.now() + ttlMinutes * 60_000).toISOString();

export const createInMemoryStore = (): BackendStore => {
  const users = new Map<string, TelegramUser>();
  const adminIds = new Set<string>();
  const products = new Map(seedProducts().map((product) => [product.id, product]));
  const orders = new Map<string, Order>();
  const paymentObservations = new Map<string, PaymentObservation>();
  const paymentReviews = new Map<string, PaymentExceptionReview>();
  const supportThreads = new Map<string, SupportThread>();
  const suggestions = new Map<string, Suggestion>();
  const notifications = new Map<string, Notification>();
  const auditLogs = new Map<string, AuditLogRecord>();
  const depositAddresses = new Map<string, DepositAddress>();
  const jobs = new Map<string, QueueJob>();

  const ensureUser = async (user: TelegramUser) => {
    const existing = users.get(user.telegramUserId);
    const nextUser = existing ? { ...existing, ...user } : user;
    users.set(user.telegramUserId, nextUser);
    return nextUser;
  };

  return {
    ensureUser,
    syncAdminUsers: async (adminTelegramIds) => {
      adminIds.clear();
      adminTelegramIds.forEach((item) => adminIds.add(item));
    },
    syncProducts: async (nextProducts) => {
      nextProducts.forEach((product) => {
        products.set(product.id, product);
      });
    },
    isAdminUser: async (telegramUserId) => adminIds.has(telegramUserId),
    listProducts: async () => Array.from(products.values()).filter((product) => product.isActive),
    findProduct: async (productId) => products.get(productId) ?? null,
    createOrderDraft: async ({ user, product, quantity, depositAddress, ttlMinutes, paymentReviewStatus = "not_required" }: CreateOrderDraftParams) => {
      const timestamp = nowIso();
      const order: Order = {
        id: randomUUID(),
        userTelegramId: user.telegramUserId,
        status: "awaiting_payment",
        items: [{ productId: product.id, quantity, unitPriceUsd: product.priceUsd }],
        amountUsd: Number((product.priceUsd * quantity).toFixed(2)),
        network: "TRON",
        token: "USDT",
        depositAddress,
        expiresAt: buildExpiresAt(ttlMinutes),
        paymentException: "none",
        paymentReviewStatus,
        paymentReviewRequired: paymentReviewStatus === "pending",
        lastConfirmedAmount: 0,
        createdAt: timestamp,
        updatedAt: timestamp
      };
      orders.set(order.id, order);
      return order;
    },
    updateOrder: async (order) => {
      const updatedOrder = { ...order, updatedAt: nowIso() };
      orders.set(order.id, updatedOrder);
      return updatedOrder;
    },
    findOrder: async (orderId) => orders.get(orderId) ?? null,
    listOrdersByUser: async (telegramUserId) =>
      Array.from(orders.values())
        .filter((order) => order.userTelegramId === telegramUserId)
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    listPendingOrders: async () => Array.from(orders.values()).filter((order) => ["awaiting_payment", "payment_seen", "confirming"].includes(order.status)),
    listPaymentObservations: async (orderId) => Array.from(paymentObservations.values()).filter((observation) => observation.orderId === orderId),
    hasPaymentObservation: async (txId) => paymentObservations.has(txId),
    recordPaymentObservation: async (observation) => {
      paymentObservations.set(observation.txId, observation);
    },
    upsertPaymentReview: async (review) => {
      paymentReviews.set(review.orderId, review);
      return review;
    },
    findPaymentReview: async (orderId) => paymentReviews.get(orderId) ?? null,
    listPaymentReviews: async () => Array.from(paymentReviews.values()),
    reserveDepositAddress: async (orderId) => {
      const address = Array.from(depositAddresses.values()).find((item) => item.state === "available");
      if (!address) {
        return null;
      }

      const updated: DepositAddress = {
        ...address,
        state: orderId ? "assigned" : "reserved",
        assignedOrderId: orderId,
        assignedAt: nowIso(),
        updatedAt: nowIso()
      };
      depositAddresses.set(updated.id, updated);
      return updated;
    },
    assignDepositAddressToOrder: async (depositAddressId, orderId) => {
      const address = depositAddresses.get(depositAddressId);
      if (!address) {
        return;
      }
      depositAddresses.set(depositAddressId, {
        ...address,
        state: "assigned",
        assignedOrderId: orderId,
        assignedAt: address.assignedAt ?? nowIso(),
        updatedAt: nowIso()
      });
    },
    listDepositAddresses: async () => Array.from(depositAddresses.values()),
    syncDepositAddresses: async (addresses) => {
      for (const address of addresses) {
        const existing = Array.from(depositAddresses.values()).find((item) => item.address === address);
        if (!existing) {
          const timestamp = nowIso();
          const id = randomUUID();
          depositAddresses.set(id, {
            id,
            address,
            state: "available",
            assignedOrderId: null,
            assignedAt: null,
            retiredAt: null,
            createdAt: timestamp,
            updatedAt: timestamp
          });
        }
      }
    },
    openSupportThread: async (userTelegramId, orderId) => {
      const existing = Array.from(supportThreads.values()).find(
        (thread) => thread.userTelegramId === userTelegramId && thread.orderId === orderId && thread.status !== "resolved"
      );
      if (existing) {
        return existing;
      }

      const timestamp = nowIso();
      const thread: SupportThread = {
        id: randomUUID(),
        userTelegramId,
        orderId,
        status: "open",
        assignedAdminChatId: null,
        messages: [
          {
            id: randomUUID(),
            senderRole: "system",
            senderTelegramId: null,
            text: "Support thread created.",
            createdAt: timestamp
          }
        ],
        createdAt: timestamp,
        updatedAt: timestamp
      };
      supportThreads.set(thread.id, thread);
      return thread;
    },
    addSupportMessage: async (threadId, senderRole, senderTelegramId, text) => {
      const thread = supportThreads.get(threadId);
      if (!thread) {
        return null;
      }

      const timestamp = nowIso();
      const updated: SupportThread = {
        ...thread,
        status: senderRole === "admin" ? "open" : "pending_admin",
        assignedAdminChatId: senderRole === "admin" ? senderTelegramId : thread.assignedAdminChatId,
        updatedAt: timestamp,
        messages: [
          ...thread.messages,
          {
            id: randomUUID(),
            senderRole,
            senderTelegramId,
            text,
            createdAt: timestamp
          }
        ]
      };
      supportThreads.set(thread.id, updated);
      return updated;
    },
    findSupportThread: async (threadId) => supportThreads.get(threadId) ?? null,
    listSupportThreads: async () => Array.from(supportThreads.values()).sort((left, right) => right.updatedAt.localeCompare(left.updatedAt)),
    createSuggestion: async (suggestion) => {
      suggestions.set(suggestion.id, suggestion);
      return suggestion;
    },
    listSuggestions: async () => Array.from(suggestions.values()).sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    enqueueNotification: async (notification) => {
      notifications.set(notification.id, notification);
      return notification;
    },
    listPendingNotifications: async () => Array.from(notifications.values()).filter((item) => item.status === "pending"),
    markNotificationDelivered: async (notificationId) => {
      const notification = notifications.get(notificationId);
      if (!notification) {
        return null;
      }
      const updated = { ...notification, status: "delivered" as const };
      notifications.set(notificationId, updated);
      return updated;
    },
    markNotificationFailed: async (notificationId) => {
      const notification = notifications.get(notificationId);
      if (!notification) {
        return null;
      }
      const updated = { ...notification, status: "failed" as const };
      notifications.set(notificationId, updated);
      return updated;
    },
    appendAuditLog: async (entry) => {
      auditLogs.set(entry.id, entry);
      return entry;
    },
    listAuditLogs: async () => Array.from(auditLogs.values()).sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
    enqueueJob: async (input: QueueJobCreateInput) => {
      const timestamp = nowIso();
      const job: QueueJob = {
        id: randomUUID(),
        type: input.type,
        status: "pending",
        payload: input.payload,
        attempts: 0,
        nextRunAt: input.nextRunAt ?? timestamp,
        lockedAt: null,
        lockedBy: null,
        lastError: null,
        createdAt: timestamp,
        updatedAt: timestamp
      };
      jobs.set(job.id, job);
      return job;
    },
    claimJobs: async (types, workerId, limit) => {
      const now = nowIso();
      const claimable = Array.from(jobs.values())
        .filter((job) => types.includes(job.type) && job.status === "pending" && job.nextRunAt <= now)
        .slice(0, limit);
      return claimable.map((job) => {
        jobs.set(job.id, { ...job, status: "processing", lockedAt: now, lockedBy: workerId, attempts: job.attempts + 1, updatedAt: now });
        return {
          id: job.id,
          type: job.type,
          payload: job.payload,
          attempts: job.attempts + 1
        } satisfies QueueJobClaimResult;
      });
    },
    completeJob: async (jobId) => {
      const job = jobs.get(jobId);
      if (job) {
        jobs.set(jobId, { ...job, status: "completed", updatedAt: nowIso() });
      }
    },
    failJob: async (jobId, error) => {
      const job = jobs.get(jobId);
      if (job) {
        jobs.set(jobId, { ...job, status: job.attempts >= 20 ? "dead_letter" : "pending", nextRunAt: new Date(Date.now() + 30_000).toISOString(), lastError: error, updatedAt: nowIso() });
      }
    }
  };
};

let singletonStore: BackendStore | null = null;

export const getStore = () => {
  if (!singletonStore) {
    singletonStore = env.NODE_ENV === "test" ? createInMemoryStore() : createPrismaStore(getPrisma());
  }

  return singletonStore;
};
