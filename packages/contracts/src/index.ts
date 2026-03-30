import { z } from "zod";

export const supportedNetwork = "TRON" as const;
export const supportedToken = "USDT" as const;

export const orderStatuses = [
  "draft",
  "awaiting_payment",
  "payment_seen",
  "confirming",
  "paid",
  "processing",
  "fulfilled",
  "cancelled",
  "expired"
] as const;

export const inventoryModes = ["unlimited", "tracked", "manual"] as const;
export const supportThreadStatuses = ["open", "pending_admin", "resolved"] as const;
export const suggestionStatuses = ["new", "reviewing", "accepted", "rejected"] as const;
export const paymentObservationStatuses = ["seen", "confirmed", "manual_review"] as const;
export const paymentExceptionReasons = ["none", "underpaid", "overpaid", "late", "duplicate"] as const;
export const paymentReviewStatuses = ["not_required", "pending", "approved", "rejected"] as const;
export const depositAddressStates = ["available", "reserved", "assigned", "retired"] as const;
export const queueJobStatuses = ["pending", "processing", "completed", "failed", "dead_letter"] as const;
export const queueJobTypes = ["deliver_notification", "scan_deposit_address", "reconcile_payment"] as const;

export const telegramUserSchema = z.object({
  telegramUserId: z.string(),
  username: z.string().nullish(),
  firstName: z.string().nullish(),
  lastName: z.string().nullish()
});

export const productSchema = z.object({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  priceUsd: z.number().positive(),
  isActive: z.boolean(),
  inventoryMode: z.enum(inventoryModes),
  stockAvailable: z.number().int().nonnegative().nullable(),
  tags: z.array(z.string()).default([])
});

export const orderItemSchema = z.object({
  productId: z.string(),
  quantity: z.number().int().positive(),
  unitPriceUsd: z.number().positive()
});

export const paymentObservationSchema = z.object({
  txId: z.string(),
  orderId: z.string(),
  from: z.string(),
  to: z.string(),
  token: z.literal(supportedToken),
  network: z.literal(supportedNetwork),
  amount: z.number().positive(),
  confirmations: z.number().int().nonnegative(),
  status: z.enum(paymentObservationStatuses),
  observedAt: z.string()
});

export const orderSchema = z.object({
  id: z.string(),
  userTelegramId: z.string(),
  status: z.enum(orderStatuses),
  items: z.array(orderItemSchema),
  amountUsd: z.number().positive(),
  network: z.literal(supportedNetwork),
  token: z.literal(supportedToken),
  depositAddress: z.string(),
  expiresAt: z.string(),
  paymentException: z.enum(paymentExceptionReasons).default("none"),
  paymentReviewStatus: z.enum(paymentReviewStatuses).default("not_required"),
  paymentReviewRequired: z.boolean().default(false),
  lastConfirmedAmount: z.number().nonnegative().default(0),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const supportMessageSchema = z.object({
  id: z.string(),
  senderRole: z.enum(["user", "admin", "system"]),
  senderTelegramId: z.string().nullable(),
  text: z.string(),
  createdAt: z.string()
});

export const supportThreadSchema = z.object({
  id: z.string(),
  userTelegramId: z.string(),
  orderId: z.string().nullable(),
  status: z.enum(supportThreadStatuses),
  assignedAdminChatId: z.string().nullable(),
  messages: z.array(supportMessageSchema),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const suggestionSchema = z.object({
  id: z.string(),
  userTelegramId: z.string(),
  text: z.string(),
  attachments: z.array(z.string()).default([]),
  status: z.enum(suggestionStatuses),
  createdAt: z.string()
});

export const notificationSchema = z.object({
  id: z.string(),
  telegramUserId: z.string(),
  type: z.enum(["order_paid", "order_created", "support_reply"]),
  message: z.string(),
  metadata: z.record(z.string(), z.string()).default({}),
  status: z.enum(["pending", "delivered", "failed"]),
  createdAt: z.string()
});

export const depositAddressSchema = z.object({
  id: z.string(),
  address: z.string(),
  state: z.enum(depositAddressStates),
  assignedOrderId: z.string().nullable(),
  assignedAt: z.string().nullable(),
  retiredAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const paymentExceptionReviewSchema = z.object({
  orderId: z.string(),
  reason: z.enum(paymentExceptionReasons),
  status: z.enum(paymentReviewStatuses),
  reviewedBy: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  note: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const queueJobSchema = z.object({
  id: z.string(),
  type: z.enum(queueJobTypes),
  status: z.enum(queueJobStatuses),
  payload: z.record(z.string(), z.string()),
  attempts: z.number().int().nonnegative(),
  nextRunAt: z.string(),
  lockedAt: z.string().nullable(),
  lockedBy: z.string().nullable(),
  lastError: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const createOrderInputSchema = z.object({
  productId: z.string(),
  quantity: z.number().int().positive().max(99)
});

export const createSuggestionInputSchema = z.object({
  text: z.string().min(3).max(1000),
  attachments: z.array(z.string()).max(5).default([])
});

export const createSupportThreadInputSchema = z.object({
  orderId: z.string().nullable()
});

export const supportMessageInputSchema = z.object({
  text: z.string().min(1).max(2000)
});

export const updateOrderStatusInputSchema = z.object({
  status: z.enum(orderStatuses)
});

export const paymentReviewInputSchema = z.object({
  status: z.enum(["approved", "rejected"]),
  note: z.string().max(1000).optional()
});

export type TelegramUser = z.infer<typeof telegramUserSchema>;
export type Product = z.infer<typeof productSchema>;
export type OrderItem = z.infer<typeof orderItemSchema>;
export type Order = z.infer<typeof orderSchema>;
export type PaymentObservation = z.infer<typeof paymentObservationSchema>;
export type SupportMessage = z.infer<typeof supportMessageSchema>;
export type SupportThread = z.infer<typeof supportThreadSchema>;
export type Suggestion = z.infer<typeof suggestionSchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type DepositAddress = z.infer<typeof depositAddressSchema>;
export type PaymentExceptionReview = z.infer<typeof paymentExceptionReviewSchema>;
export type QueueJob = z.infer<typeof queueJobSchema>;
export type CreateOrderInput = z.infer<typeof createOrderInputSchema>;
