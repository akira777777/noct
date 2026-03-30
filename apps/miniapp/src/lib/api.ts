import type { Order, Product, Suggestion, SupportThread, TelegramUser } from "@noct/contracts";
import { getTelegramInitData } from "./telegram";

const configuredBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? "").trim();
const baseUrl = configuredBaseUrl.replace(/\/+$/, "");
const devTelegramUserId = import.meta.env.VITE_DEV_TELEGRAM_USER_ID ?? "";

const createHeaders = () => {
  const initData = getTelegramInitData();
  return {
    "Content-Type": "application/json",
    ...(initData ? { Authorization: `tma ${initData}` } : {}),
    ...(!initData && devTelegramUserId ? { "x-dev-telegram-user-id": devTelegramUserId } : {})
  };
};

const request = async <T>(path: string, init?: RequestInit) => {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      ...createHeaders(),
      ...(init?.headers ?? {})
    }
  });

  if (!response.ok) {
    const payload = await response.text();
    throw new Error(payload || `Request failed for ${path}.`);
  }

  return (await response.json()) as T;
};

export const api = {
  bootstrapSession: () => request<{ user: TelegramUser }>("/session/telegram", { method: "POST" }),
  listProducts: () => request<{ items: Product[] }>("/catalog/products"),
  createOrder: (body: { productId: string; quantity: number }) =>
    request<{ order: Order; paymentInstruction: { depositAddress: string; amountUsd: number; expiresAt: string } }>("/api/orders", {
      method: "POST",
      body: JSON.stringify(body)
    }),
  listOrders: () => request<{ items: Array<{ id: string; status: string; amountUsd: number; paymentException: string; expiresAt: string }> }>("/api/orders/me"),
  createSupportThread: (orderId: string | null) =>
    request<{ thread: SupportThread }>("/api/support/threads", {
      method: "POST",
      body: JSON.stringify({ orderId })
    }),
  sendSupportMessage: (threadId: string, text: string) =>
    request<{ thread: SupportThread }>(`/api/support/threads/${threadId}/messages`, {
      method: "POST",
      body: JSON.stringify({ text })
    }),
  createSuggestion: (body: { text: string; attachments: string[] }) =>
    request<{ suggestion: Suggestion }>("/api/suggestions", {
      method: "POST",
      body: JSON.stringify(body)
    }),
  listAdminOrders: () =>
    request<{ items: Order[]; reviews: Array<{ orderId: string; reason: string; status: string; note: string | null }> }>("/api/admin/orders"),
  listAdminPaymentReviews: () =>
    request<{ items: Array<{ orderId: string; reason: string; status: string; note: string | null }> }>("/api/admin/payment-reviews"),
  reviewPayment: (orderId: string, body: { status: "approved" | "rejected"; note?: string }) =>
    request<{ order: Order }>(`/api/admin/payment-reviews/${orderId}`, {
      method: "PATCH",
      body: JSON.stringify(body)
    }),
  listAdminSupportThreads: () =>
    request<{ items: SupportThread[] }>("/api/admin/support/threads"),
  replyToSupportThread: (threadId: string, text: string) =>
    request<{ thread: SupportThread }>(`/api/admin/support/threads/${threadId}/reply`, {
      method: "POST",
      body: JSON.stringify({ text })
    }),
  listAdminSuggestions: () =>
    request<{ items: Suggestion[] }>("/api/admin/suggestions"),
  listAdminAuditLogs: () =>
    request<{ items: Array<{ id: string; actor: string; action: string; targetId: string; createdAt: string }> }>("/api/admin/audit-logs"),
  listDepositAddresses: () =>
    request<{ items: Array<{ id: string; address: string; state: string; assignedOrderId: string | null }> }>("/api/admin/deposit-addresses")
};
