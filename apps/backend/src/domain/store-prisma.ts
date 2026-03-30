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
import type { Prisma, PrismaClient } from "@prisma/client";
import { nowIso } from "../lib/clock.js";
import type { AuditLogRecord, BackendStore, CreateOrderDraftParams, QueueJobClaimResult, QueueJobCreateInput } from "./types.js";

const toNumber = (value: Prisma.Decimal | number | string | null | undefined) => Number(value ?? 0);
const toIso = (value: Date | string | null | undefined) => (value instanceof Date ? value.toISOString() : value ?? null);

const mapProduct = (product: {
  id: string;
  slug: string;
  title: string;
  description: string;
  priceUsd: Prisma.Decimal;
  isActive: boolean;
  inventoryMode: string;
  stockAvailable: number | null;
  tags: string[];
}): Product => ({
  id: product.id,
  slug: product.slug,
  title: product.title,
  description: product.description,
  priceUsd: toNumber(product.priceUsd),
  isActive: product.isActive,
  inventoryMode: product.inventoryMode as Product["inventoryMode"],
  stockAvailable: product.stockAvailable,
  tags: product.tags
});

const mapOrder = (order: {
  id: string;
  status: string;
  amountUsd: Prisma.Decimal;
  network: string;
  token: string;
  expiresAt: Date;
  paymentException: string;
  paymentReviewStatus: string;
  lastConfirmedAmount: Prisma.Decimal;
  createdAt: Date;
  updatedAt: Date;
  user: { telegramUserId: string };
  items: Array<{ productId: string; quantity: number; unitPriceUsd: Prisma.Decimal }>;
  depositAddress: { address: string } | null;
}): Order => ({
  id: order.id,
  userTelegramId: order.user.telegramUserId,
  status: order.status as Order["status"],
  items: order.items.map((item) => ({
    productId: item.productId,
    quantity: item.quantity,
    unitPriceUsd: toNumber(item.unitPriceUsd)
  })),
  amountUsd: toNumber(order.amountUsd),
  network: order.network as Order["network"],
  token: order.token as Order["token"],
  depositAddress: order.depositAddress?.address ?? "",
  expiresAt: order.expiresAt.toISOString(),
  paymentException: order.paymentException as Order["paymentException"],
  paymentReviewStatus: order.paymentReviewStatus as Order["paymentReviewStatus"],
  paymentReviewRequired: order.paymentReviewStatus === "pending",
  lastConfirmedAmount: toNumber(order.lastConfirmedAmount),
  createdAt: order.createdAt.toISOString(),
  updatedAt: order.updatedAt.toISOString()
});

const mapObservation = (observation: {
  txId: string;
  orderId: string;
  fromAddress: string;
  toAddress: string;
  token: string;
  network: string;
  amount: Prisma.Decimal;
  confirmations: number;
  status: string;
  observedAt: Date;
}): PaymentObservation => ({
  txId: observation.txId,
  orderId: observation.orderId,
  from: observation.fromAddress,
  to: observation.toAddress,
  token: observation.token as PaymentObservation["token"],
  network: observation.network as PaymentObservation["network"],
  amount: toNumber(observation.amount),
  confirmations: observation.confirmations,
  status: observation.status as PaymentObservation["status"],
  observedAt: observation.observedAt.toISOString()
});

const mapSupportThread = (thread: {
  id: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  orderId: string | null;
  assignedAdminTelegramId: string | null;
  user: { telegramUserId: string };
  messages: Array<{ id: string; senderRole: string; senderTelegramId: string | null; text: string; createdAt: Date }>;
}): SupportThread => ({
  id: thread.id,
  userTelegramId: thread.user.telegramUserId,
  orderId: thread.orderId,
  status: thread.status as SupportThread["status"],
  assignedAdminChatId: thread.assignedAdminTelegramId,
  messages: thread.messages.map((message) => ({
    id: message.id,
    senderRole: message.senderRole as "user" | "admin" | "system",
    senderTelegramId: message.senderTelegramId,
    text: message.text,
    createdAt: message.createdAt.toISOString()
  })),
  createdAt: thread.createdAt.toISOString(),
  updatedAt: thread.updatedAt.toISOString()
});

const mapSuggestion = (suggestion: {
  id: string;
  text: string;
  attachments: string[];
  status: string;
  createdAt: Date;
  user: { telegramUserId: string };
}): Suggestion => ({
  id: suggestion.id,
  userTelegramId: suggestion.user.telegramUserId,
  text: suggestion.text,
  attachments: suggestion.attachments,
  status: suggestion.status as Suggestion["status"],
  createdAt: suggestion.createdAt.toISOString()
});

const mapNotification = (notification: {
  id: string;
  telegramUserId: string;
  type: string;
  message: string;
  metadata: Prisma.JsonValue;
  status: string;
  createdAt: Date;
}): Notification => ({
  id: notification.id,
  telegramUserId: notification.telegramUserId,
  type: notification.type as Notification["type"],
  message: notification.message,
  metadata: (notification.metadata as Record<string, string>) ?? {},
  status: notification.status as Notification["status"],
  createdAt: notification.createdAt.toISOString()
});

const mapDepositAddress = (address: {
  id: string;
  address: string;
  state: string;
  assignedOrderId: string | null;
  assignedAt: Date | null;
  retiredAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): DepositAddress => ({
  id: address.id,
  address: address.address,
  state: address.state as DepositAddress["state"],
  assignedOrderId: address.assignedOrderId,
  assignedAt: toIso(address.assignedAt),
  retiredAt: toIso(address.retiredAt),
  createdAt: address.createdAt.toISOString(),
  updatedAt: address.updatedAt.toISOString()
});

const mapPaymentReview = (review: {
  orderId: string;
  reason: string;
  status: string;
  reviewedByAdminId: string | null;
  reviewedAt: Date | null;
  note: string | null;
  createdAt: Date;
  updatedAt: Date;
}): PaymentExceptionReview => ({
  orderId: review.orderId,
  reason: review.reason as PaymentExceptionReview["reason"],
  status: review.status as PaymentExceptionReview["status"],
  reviewedBy: review.reviewedByAdminId,
  reviewedAt: toIso(review.reviewedAt),
  note: review.note,
  createdAt: review.createdAt.toISOString(),
  updatedAt: review.updatedAt.toISOString()
});

const mapQueueJob = (job: {
  id: string;
  type: string;
  status: string;
  payload: Prisma.JsonValue;
  attempts: number;
  nextRunAt: Date;
  lockedAt: Date | null;
  lockedBy: string | null;
  lastError: string | null;
  createdAt: Date;
  updatedAt: Date;
}): QueueJob => ({
  id: job.id,
  type: job.type as QueueJob["type"],
  status: job.status as QueueJob["status"],
  payload: (job.payload as Record<string, string>) ?? {},
  attempts: job.attempts,
  nextRunAt: job.nextRunAt.toISOString(),
  lockedAt: toIso(job.lockedAt),
  lockedBy: job.lockedBy,
  lastError: job.lastError,
  createdAt: job.createdAt.toISOString(),
  updatedAt: job.updatedAt.toISOString()
});

export const createPrismaStore = (prisma: PrismaClient): BackendStore => ({
  ensureUser: async (user) => {
    const record = await prisma.user.upsert({
      where: { telegramUserId: user.telegramUserId },
      update: {
        username: user.username ?? undefined,
        firstName: user.firstName ?? undefined,
        lastName: user.lastName ?? undefined
      },
      create: {
        telegramUserId: user.telegramUserId,
        username: user.username ?? undefined,
        firstName: user.firstName ?? undefined,
        lastName: user.lastName ?? undefined
      }
    });

    return {
      telegramUserId: record.telegramUserId,
      username: record.username,
      firstName: record.firstName,
      lastName: record.lastName
    };
  },
  syncAdminUsers: async (adminTelegramIds) => {
    for (const telegramUserId of adminTelegramIds) {
      const user = await prisma.user.upsert({
        where: { telegramUserId },
        update: {},
        create: { telegramUserId }
      });

      await prisma.adminUser.upsert({
        where: { telegramUserId },
        update: { isActive: true, userId: user.id },
        create: {
          telegramUserId,
          userId: user.id,
          displayName: telegramUserId
        }
      });
    }

    await prisma.adminUser.updateMany({
      where: {
        telegramUserId: { notIn: adminTelegramIds }
      },
      data: { isActive: false }
    });
  },
  syncProducts: async (products) => {
    for (const product of products) {
      await prisma.product.upsert({
        where: { id: product.id },
        update: {
          slug: product.slug,
          title: product.title,
          description: product.description,
          priceUsd: product.priceUsd,
          isActive: product.isActive,
          inventoryMode: product.inventoryMode,
          stockAvailable: product.stockAvailable,
          tags: product.tags
        },
        create: {
          id: product.id,
          slug: product.slug,
          title: product.title,
          description: product.description,
          priceUsd: product.priceUsd,
          isActive: product.isActive,
          inventoryMode: product.inventoryMode,
          stockAvailable: product.stockAvailable,
          tags: product.tags
        }
      });
    }
  },
  isAdminUser: async (telegramUserId) => {
    const admin = await prisma.adminUser.findUnique({
      where: { telegramUserId },
      select: { isActive: true }
    });
    return Boolean(admin?.isActive);
  },
  listProducts: async () => {
    const items = await prisma.product.findMany({
      where: { isActive: true },
      orderBy: { title: "asc" }
    });
    return items.map(mapProduct);
  },
  findProduct: async (productId) => {
    const item = await prisma.product.findUnique({ where: { id: productId } });
    return item ? mapProduct(item) : null;
  },
  createOrderDraft: async ({ user, product, quantity, depositAddress, depositAddressId, ttlMinutes, paymentReviewStatus = "not_required" }) => {
    const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);
    const userRecord = await prisma.user.findUniqueOrThrow({ where: { telegramUserId: user.telegramUserId } });
    const order = await prisma.order.create({
      data: {
        userId: userRecord.id,
        status: "awaiting_payment",
        amountUsd: product.priceUsd * quantity,
        network: "TRON",
        token: "USDT",
        depositAddressId: depositAddressId ?? null,
        expiresAt,
        paymentException: "none",
        paymentReviewStatus,
        lastConfirmedAmount: 0,
        items: {
          create: {
            productId: product.id,
            quantity,
            unitPriceUsd: product.priceUsd
          }
        }
      },
      include: {
        user: true,
        items: true,
        depositAddress: true
      }
    });

    if (!order.depositAddressId && depositAddress) {
      return {
        ...mapOrder(order),
        depositAddress
      };
    }

    return mapOrder(order);
  },
  updateOrder: async (order) => {
    const record = await prisma.order.update({
      where: { id: order.id },
      data: {
        status: order.status,
        paymentException: order.paymentException,
        paymentReviewStatus: order.paymentReviewStatus,
        lastConfirmedAmount: order.lastConfirmedAmount
      },
      include: {
        user: true,
        items: true,
        depositAddress: true
      }
    });
    return mapOrder(record);
  },
  findOrder: async (orderId) => {
    const record = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        user: true,
        items: true,
        depositAddress: true
      }
    });
    return record ? mapOrder(record) : null;
  },
  listOrdersByUser: async (telegramUserId) => {
    const records = await prisma.order.findMany({
      where: { user: { telegramUserId } },
      include: {
        user: true,
        items: true,
        depositAddress: true
      },
      orderBy: { createdAt: "desc" }
    });
    return records.map(mapOrder);
  },
  listPendingOrders: async () => {
    const records = await prisma.order.findMany({
      where: {
        status: { in: ["awaiting_payment", "payment_seen", "confirming"] }
      },
      include: {
        user: true,
        items: true,
        depositAddress: true
      },
      orderBy: { createdAt: "asc" }
    });
    return records.map(mapOrder);
  },
  listPaymentObservations: async (orderId) => {
    const observations = await prisma.paymentObservation.findMany({
      where: { orderId },
      orderBy: { observedAt: "asc" }
    });
    return observations.map(mapObservation);
  },
  hasPaymentObservation: async (txId) => {
    const observation = await prisma.paymentObservation.findUnique({ where: { txId }, select: { id: true } });
    return Boolean(observation);
  },
  recordPaymentObservation: async (observation) => {
    await prisma.paymentObservation.create({
      data: {
        txId: observation.txId,
        orderId: observation.orderId,
        fromAddress: observation.from,
        toAddress: observation.to,
        token: observation.token,
        network: observation.network,
        amount: observation.amount,
        confirmations: observation.confirmations,
        status: observation.status,
        observedAt: new Date(observation.observedAt)
      }
    });
  },
  upsertPaymentReview: async (review) => {
    const record = await prisma.paymentExceptionReview.upsert({
      where: { orderId: review.orderId },
      update: {
        reason: review.reason,
        status: review.status,
        reviewedByAdminId: review.reviewedBy ?? undefined,
        reviewedAt: review.reviewedAt ? new Date(review.reviewedAt) : null,
        note: review.note ?? undefined
      },
      create: {
        orderId: review.orderId,
        reason: review.reason,
        status: review.status,
        reviewedByAdminId: review.reviewedBy ?? undefined,
        reviewedAt: review.reviewedAt ? new Date(review.reviewedAt) : undefined,
        note: review.note ?? undefined
      }
    });
    return mapPaymentReview(record);
  },
  findPaymentReview: async (orderId) => {
    const record = await prisma.paymentExceptionReview.findUnique({ where: { orderId } });
    return record ? mapPaymentReview(record) : null;
  },
  listPaymentReviews: async () => {
    const records = await prisma.paymentExceptionReview.findMany({ orderBy: { updatedAt: "desc" } });
    return records.map(mapPaymentReview);
  },
  reserveDepositAddress: async (orderId) => {
    const record = await prisma.depositAddress.findFirst({
      where: { state: "available" },
      orderBy: { createdAt: "asc" }
    });
    if (!record) {
      return null;
    }

    const updated = await prisma.depositAddress.update({
      where: { id: record.id },
      data: {
        state: orderId ? "assigned" : "reserved",
        assignedOrderId: orderId,
        assignedAt: new Date()
      }
    });
    return mapDepositAddress(updated);
  },
  assignDepositAddressToOrder: async (depositAddressId, orderId) => {
    await prisma.depositAddress.update({
      where: { id: depositAddressId },
      data: {
        state: "assigned",
        assignedOrderId: orderId,
        assignedAt: new Date()
      }
    });
  },
  listDepositAddresses: async () => {
    const records = await prisma.depositAddress.findMany({ orderBy: { createdAt: "asc" } });
    return records.map(mapDepositAddress);
  },
  syncDepositAddresses: async (addresses) => {
    for (const address of addresses) {
      await prisma.depositAddress.upsert({
        where: { address },
        update: {
          retiredAt: null,
          state: "available"
        },
        create: {
          address,
          state: "available"
        }
      });
    }
  },
  openSupportThread: async (userTelegramId, orderId) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { telegramUserId: userTelegramId } });
    const existing = await prisma.supportThread.findFirst({
      where: {
        userId: user.id,
        orderId,
        status: { not: "resolved" }
      },
      include: {
        user: true,
        messages: { orderBy: { createdAt: "asc" } }
      }
    });

    if (existing) {
      return mapSupportThread(existing);
    }

    const record = await prisma.supportThread.create({
      data: {
        userId: user.id,
        orderId,
        status: "open",
        messages: {
          create: {
            senderRole: "system",
            senderTelegramId: null,
            text: "Support thread created."
          }
        }
      },
      include: {
        user: true,
        messages: { orderBy: { createdAt: "asc" } }
      }
    });
    return mapSupportThread(record);
  },
  addSupportMessage: async (threadId, senderRole, senderTelegramId, text) => {
    const record = await prisma.supportThread.update({
      where: { id: threadId },
      data: {
        status: senderRole === "admin" ? "open" : "pending_admin",
        assignedAdminTelegramId: senderRole === "admin" ? senderTelegramId : undefined,
        messages: {
          create: {
            senderRole,
            senderTelegramId,
            text
          }
        }
      },
      include: {
        user: true,
        messages: { orderBy: { createdAt: "asc" } }
      }
    }).catch(() => null);

    return record ? mapSupportThread(record) : null;
  },
  findSupportThread: async (threadId) => {
    const record = await prisma.supportThread.findUnique({
      where: { id: threadId },
      include: {
        user: true,
        messages: { orderBy: { createdAt: "asc" } }
      }
    });
    return record ? mapSupportThread(record) : null;
  },
  listSupportThreads: async () => {
    const records = await prisma.supportThread.findMany({
      include: {
        user: true,
        messages: { orderBy: { createdAt: "asc" } }
      },
      orderBy: { updatedAt: "desc" }
    });
    return records.map(mapSupportThread);
  },
  createSuggestion: async (suggestion) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { telegramUserId: suggestion.userTelegramId } });
    const record = await prisma.suggestion.create({
      data: {
        userId: user.id,
        text: suggestion.text,
        attachments: suggestion.attachments,
        status: suggestion.status
      },
      include: { user: true }
    });
    return mapSuggestion(record);
  },
  listSuggestions: async () => {
    const records = await prisma.suggestion.findMany({
      include: { user: true },
      orderBy: { createdAt: "desc" }
    });
    return records.map(mapSuggestion);
  },
  enqueueNotification: async (notification) => {
    const record = await prisma.notification.create({
      data: {
        telegramUserId: notification.telegramUserId,
        type: notification.type,
        message: notification.message,
        metadata: notification.metadata,
        status: notification.status
      }
    });
    return mapNotification(record);
  },
  listPendingNotifications: async () => {
    const records = await prisma.notification.findMany({
      where: { status: "pending" },
      orderBy: { createdAt: "asc" }
    });
    return records.map(mapNotification);
  },
  markNotificationDelivered: async (notificationId) => {
    const record = await prisma.notification.update({
      where: { id: notificationId },
      data: { status: "delivered" }
    }).catch(() => null);
    return record ? mapNotification(record) : null;
  },
  markNotificationFailed: async (notificationId) => {
    const record = await prisma.notification.update({
      where: { id: notificationId },
      data: { status: "failed" }
    }).catch(() => null);
    return record ? mapNotification(record) : null;
  },
  appendAuditLog: async (entry) => {
    const record = await prisma.auditLog.create({
      data: {
        actor: entry.actor,
        action: entry.action,
        targetId: entry.targetId,
        metadata: entry.metadata
      }
    });
    return {
      id: record.id,
      actor: record.actor,
      action: record.action,
      targetId: record.targetId,
      createdAt: record.createdAt.toISOString(),
      metadata: record.metadata as Record<string, string>
    };
  },
  listAuditLogs: async () => {
    const records = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" }
    });
    return records.map((record) => ({
      id: record.id,
      actor: record.actor,
      action: record.action,
      targetId: record.targetId,
      createdAt: record.createdAt.toISOString(),
      metadata: record.metadata as Record<string, string>
    }));
  },
  enqueueJob: async (job) => {
    const record = job.dedupeKey
      ? await prisma.queueJob.upsert({
          where: { dedupeKey: job.dedupeKey },
          update: {
            payload: job.payload,
            nextRunAt: job.nextRunAt ? new Date(job.nextRunAt) : new Date(),
            status: "pending",
            lastError: null
          },
          create: {
            type: job.type,
            payload: job.payload,
            dedupeKey: job.dedupeKey,
            nextRunAt: job.nextRunAt ? new Date(job.nextRunAt) : new Date()
          }
        })
      : await prisma.queueJob.create({
          data: {
            type: job.type,
            payload: job.payload,
            nextRunAt: job.nextRunAt ? new Date(job.nextRunAt) : new Date()
          }
        });

    return mapQueueJob(record);
  },
  claimJobs: async (types, workerId, limit) => {
    const now = new Date();
    const candidates = await prisma.queueJob.findMany({
      where: {
        type: { in: types as never[] },
        status: "pending",
        nextRunAt: { lte: now }
      },
      orderBy: { nextRunAt: "asc" },
      take: limit
    });

    const claimed: QueueJobClaimResult[] = [];
    for (const job of candidates) {
      const updated = await prisma.queueJob.updateMany({
        where: {
          id: job.id,
          status: "pending"
        },
        data: {
          status: "processing",
          lockedAt: now,
          lockedBy: workerId,
          attempts: { increment: 1 }
        }
      });

      if (updated.count === 1) {
        claimed.push({
          id: job.id,
          type: job.type as QueueJob["type"],
          payload: (job.payload as Record<string, string>) ?? {},
          attempts: job.attempts + 1
        });
      }
    }

    return claimed;
  },
  completeJob: async (jobId) => {
    await prisma.queueJob.update({
      where: { id: jobId },
      data: {
        status: "completed",
        lockedAt: null,
        lockedBy: null,
        lastError: null
      }
    }).catch(() => undefined);
  },
  failJob: async (jobId, error) => {
    const job = await prisma.queueJob.findUnique({ where: { id: jobId } });
    if (!job) {
      return;
    }

    const nextStatus = job.attempts >= job.maxAttempts ? "dead_letter" : "pending";
    await prisma.queueJob.update({
      where: { id: jobId },
      data: {
        status: nextStatus,
        lockedAt: null,
        lockedBy: null,
        nextRunAt: new Date(Date.now() + 30_000),
        lastError: error.slice(0, 2000)
      }
    });
  }
});
