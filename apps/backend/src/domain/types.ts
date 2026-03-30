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

export type AuditLogRecord = {
  id: string;
  actor: string;
  action: string;
  targetId: string;
  createdAt: string;
  metadata: Record<string, string>;
};

export type CreateOrderDraftParams = {
  user: TelegramUser;
  product: Product;
  quantity: number;
  depositAddress: string;
  depositAddressId?: string | null;
  ttlMinutes: number;
  paymentReviewStatus?: Order["paymentReviewStatus"];
};

export type QueueJobType = QueueJob["type"];

export type QueueJobCreateInput = {
  type: QueueJob["type"];
  payload: Record<string, string>;
  dedupeKey?: string;
  nextRunAt?: string;
};

export type QueueJobClaimResult = {
  id: string;
  type: QueueJob["type"];
  payload: Record<string, string>;
  attempts: number;
};

export type BackendStore = {
  ensureUser: (user: TelegramUser) => Promise<TelegramUser>;
  syncAdminUsers: (adminTelegramIds: string[]) => Promise<void>;
  syncProducts: (products: Product[]) => Promise<void>;
  isAdminUser: (telegramUserId: string) => Promise<boolean>;
  listProducts: () => Promise<Product[]>;
  findProduct: (productId: string) => Promise<Product | null>;
  createOrderDraft: (params: CreateOrderDraftParams) => Promise<Order>;
  updateOrder: (order: Order) => Promise<Order>;
  findOrder: (orderId: string) => Promise<Order | null>;
  listOrdersByUser: (telegramUserId: string) => Promise<Order[]>;
  listPendingOrders: () => Promise<Order[]>;
  listPaymentObservations: (orderId: string) => Promise<PaymentObservation[]>;
  hasPaymentObservation: (txId: string) => Promise<boolean>;
  recordPaymentObservation: (observation: PaymentObservation) => Promise<void>;
  upsertPaymentReview: (review: PaymentExceptionReview) => Promise<PaymentExceptionReview>;
  findPaymentReview: (orderId: string) => Promise<PaymentExceptionReview | null>;
  listPaymentReviews: () => Promise<PaymentExceptionReview[]>;
  reserveDepositAddress: (orderId: string | null) => Promise<DepositAddress | null>;
  assignDepositAddressToOrder: (depositAddressId: string, orderId: string) => Promise<void>;
  listDepositAddresses: () => Promise<DepositAddress[]>;
  syncDepositAddresses: (addresses: string[]) => Promise<void>;
  openSupportThread: (userTelegramId: string, orderId: string | null) => Promise<SupportThread>;
  addSupportMessage: (
    threadId: string,
    senderRole: "user" | "admin" | "system",
    senderTelegramId: string | null,
    text: string
  ) => Promise<SupportThread | null>;
  findSupportThread: (threadId: string) => Promise<SupportThread | null>;
  listSupportThreads: () => Promise<SupportThread[]>;
  createSuggestion: (suggestion: Suggestion) => Promise<Suggestion>;
  listSuggestions: () => Promise<Suggestion[]>;
  enqueueNotification: (notification: Notification) => Promise<Notification>;
  listPendingNotifications: () => Promise<Notification[]>;
  markNotificationDelivered: (notificationId: string) => Promise<Notification | null>;
  markNotificationFailed: (notificationId: string) => Promise<Notification | null>;
  appendAuditLog: (entry: AuditLogRecord) => Promise<AuditLogRecord>;
  listAuditLogs: () => Promise<AuditLogRecord[]>;
  enqueueJob: (job: QueueJobCreateInput) => Promise<QueueJob>;
  claimJobs: (types: QueueJobType[], workerId: string, limit: number) => Promise<QueueJobClaimResult[]>;
  completeJob: (jobId: string) => Promise<void>;
  failJob: (jobId: string, error: string) => Promise<void>;
};
