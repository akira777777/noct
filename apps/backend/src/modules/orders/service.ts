import { randomUUID } from "node:crypto";
import type {
  CreateOrderInput,
  Notification,
  Order,
  PaymentExceptionReview,
  PaymentObservation,
  TelegramUser
} from "@noct/contracts";
import type { BackendStore } from "../../domain/types.js";
import { nowIso } from "../../lib/clock.js";
import { env } from "../../config.js";

const createNotification = (
  telegramUserId: string,
  type: Notification["type"],
  message: string,
  metadata: Record<string, string>
): Notification => ({
  id: randomUUID(),
  telegramUserId,
  type,
  message,
  metadata,
  status: "pending",
  createdAt: nowIso()
});

const ensurePaymentReview = async (
  store: BackendStore,
  orderId: string,
  reason: PaymentExceptionReview["reason"],
  status: PaymentExceptionReview["status"],
  note?: string
) =>
  store.upsertPaymentReview({
    orderId,
    reason,
    status,
    reviewedBy: null,
    reviewedAt: null,
    note: note ?? null,
    createdAt: nowIso(),
    updatedAt: nowIso()
  });

export const createOrderDraft = async (store: BackendStore, user: TelegramUser, input: CreateOrderInput) => {
  const product = await store.findProduct(input.productId);
  if (!product || !product.isActive) {
    throw new Error("Product not found.");
  }

  const ensuredUser = await store.ensureUser(user);
  const reservedAddress = await store.reserveDepositAddress(null);
  const sharedStagingAddress = env.TRON_SHARED_STAGING_ADDRESS.trim();

  if (!reservedAddress && !sharedStagingAddress) {
    throw new Error("No deposit address inventory available.");
  }

  const paymentReviewStatus = reservedAddress ? "not_required" : "pending";
  const order = await store.createOrderDraft({
    user: ensuredUser,
    product,
    quantity: input.quantity,
    depositAddress: reservedAddress?.address ?? sharedStagingAddress,
    depositAddressId: reservedAddress?.id ?? null,
    ttlMinutes: env.ORDER_TTL_MINUTES,
    paymentReviewStatus
  });

  if (reservedAddress) {
    await store.assignDepositAddressToOrder(reservedAddress.id, order.id);
  } else {
    await ensurePaymentReview(store, order.id, "none", "pending", "Shared staging address requires manual review.");
  }

  const notification = await store.enqueueNotification(
    createNotification(
      order.userTelegramId,
      "order_created",
      `Order ${order.id} created. Complete payment ${order.amountUsd} USDT on TRON.`,
      { orderId: order.id }
    )
  );

  await store.enqueueJob({
    type: "deliver_notification",
    payload: {
      notificationId: notification.id,
      telegramUserId: notification.telegramUserId,
      message: notification.message
    },
    dedupeKey: `deliver-notification:${notification.id}`
  });

  await store.enqueueJob({
    type: "scan_deposit_address",
    payload: {
      orderId: order.id,
      depositAddress: order.depositAddress
    },
    dedupeKey: `scan-order:${order.id}`
  });

  await store.appendAuditLog({
    id: randomUUID(),
    actor: order.userTelegramId,
    action: "order_created",
    targetId: order.id,
    createdAt: nowIso(),
    metadata: { productId: product.id, depositAddress: order.depositAddress }
  });

  return order;
};

export const applyPaymentObservation = async (store: BackendStore, orderId: string, observation: PaymentObservation) => {
  const order = await store.findOrder(orderId);
  if (!order) {
    throw new Error("Order not found.");
  }

  const isDuplicate = await store.hasPaymentObservation(observation.txId);
  if (isDuplicate) {
    await ensurePaymentReview(store, orderId, "duplicate", "pending", `Duplicate tx ${observation.txId} detected.`);
    return {
      order: {
        ...order,
        paymentException: "duplicate",
        paymentReviewStatus: "pending",
        paymentReviewRequired: true
      },
      observationStored: false,
      notificationCreated: false
    };
  }

  await store.recordPaymentObservation(observation);
  const observations = await store.listPaymentObservations(orderId);

  const confirmedAmount = observations
    .filter((item) => item.confirmations >= env.PAYMENT_CONFIRMATIONS_REQUIRED)
    .reduce((sum, item) => sum + item.amount, 0);
  const totalAmount = observations.reduce((sum, item) => sum + item.amount, 0);
  const maxConfirmations = observations.reduce((max, item) => Math.max(max, item.confirmations), 0);
  const isLate = new Date(order.expiresAt).getTime() < Date.now();

  let paymentException: Order["paymentException"] = "none";
  let paymentReviewStatus: Order["paymentReviewStatus"] = "not_required";
  let nextStatus: Order["status"] = totalAmount > 0 ? "payment_seen" : order.status;

  if (isLate && totalAmount > 0) {
    paymentException = "late";
    paymentReviewStatus = "pending";
  } else if (totalAmount < order.amountUsd) {
    paymentException = "underpaid";
    paymentReviewStatus = "pending";
  } else if (totalAmount > order.amountUsd) {
    paymentException = "overpaid";
    paymentReviewStatus = "pending";
  } else if (confirmedAmount >= order.amountUsd) {
    nextStatus = "paid";
  } else if (maxConfirmations > 0) {
    nextStatus = "confirming";
  }

  if (paymentReviewStatus === "pending") {
    await ensurePaymentReview(store, order.id, paymentException, "pending", `Payment requires operator review for tx ${observation.txId}.`);
  }

  const updatedOrder = await store.updateOrder({
    ...order,
    status: paymentReviewStatus === "pending" ? "payment_seen" : nextStatus,
    paymentException,
    paymentReviewStatus,
    paymentReviewRequired: paymentReviewStatus === "pending",
    lastConfirmedAmount: confirmedAmount
  });

  let notificationCreated = false;
  if (order.status !== "paid" && updatedOrder.status === "paid") {
    const notification = await store.enqueueNotification(
      createNotification(
        updatedOrder.userTelegramId,
        "order_paid",
        `Payment confirmed for order ${updatedOrder.id}. Your order is now being processed.`,
        { orderId: updatedOrder.id }
      )
    );
    await store.enqueueJob({
      type: "deliver_notification",
      payload: {
        notificationId: notification.id,
        telegramUserId: notification.telegramUserId,
        message: notification.message
      },
      dedupeKey: `deliver-notification:${notification.id}`
    });
    notificationCreated = true;
  } else {
    await store.enqueueJob({
      type: "scan_deposit_address",
      payload: { orderId: updatedOrder.id, depositAddress: updatedOrder.depositAddress },
      dedupeKey: `scan-order:${updatedOrder.id}`,
      nextRunAt: new Date(Date.now() + env.TRON_WATCHER_POLL_MS).toISOString()
    });
  }

  await store.appendAuditLog({
    id: randomUUID(),
    actor: "watcher",
    action: "payment_observed",
    targetId: updatedOrder.id,
    createdAt: nowIso(),
    metadata: {
      txId: observation.txId,
      status: updatedOrder.status,
      paymentException: updatedOrder.paymentException
    }
  });

  return {
    order: updatedOrder,
    observationStored: true,
    notificationCreated
  };
};

export const reviewPaymentException = async (
  store: BackendStore,
  orderId: string,
  reviewerTelegramId: string,
  status: "approved" | "rejected",
  note?: string
) => {
  const order = await store.findOrder(orderId);
  if (!order) {
    throw new Error("Order not found.");
  }

  const existingReview = await store.findPaymentReview(orderId);
  if (!existingReview) {
    throw new Error("Payment review not found.");
  }

  const review = await store.upsertPaymentReview({
    ...existingReview,
    status,
    reviewedBy: reviewerTelegramId,
    reviewedAt: nowIso(),
    note: note ?? existingReview.note,
    updatedAt: nowIso()
  });

  const updatedOrder = await store.updateOrder({
    ...order,
    status: status === "approved" ? "paid" : "payment_seen",
    paymentReviewStatus: status,
    paymentReviewRequired: status !== "approved"
  });

  await store.appendAuditLog({
    id: randomUUID(),
    actor: reviewerTelegramId,
    action: "payment_review_updated",
    targetId: orderId,
    createdAt: nowIso(),
    metadata: { status }
  });

  if (status === "approved") {
    const notification = await store.enqueueNotification(
      createNotification(
        updatedOrder.userTelegramId,
        "order_paid",
        `Order ${updatedOrder.id} was manually approved and is now marked as paid.`,
        { orderId: updatedOrder.id }
      )
    );

    await store.enqueueJob({
      type: "deliver_notification",
      payload: {
        notificationId: notification.id,
        telegramUserId: notification.telegramUserId,
        message: notification.message
      },
      dedupeKey: `deliver-notification:${notification.id}`
    });
  }

  return { review, order: updatedOrder };
};

export const getUserOrderSummaries = async (store: BackendStore, telegramUserId: string) =>
  (await store.listOrdersByUser(telegramUserId)).map((order) => ({
    id: order.id,
    status: order.status,
    amountUsd: order.amountUsd,
    expiresAt: order.expiresAt,
    paymentException: order.paymentException,
    paymentReviewStatus: order.paymentReviewStatus,
    paymentReviewRequired: order.paymentReviewRequired,
    lastConfirmedAmount: order.lastConfirmedAmount,
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0)
  }));
