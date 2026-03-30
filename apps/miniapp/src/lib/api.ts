import type { Order, Product, Suggestion, SupportThread, TelegramUser } from "@noct/contracts";
import { getTelegramInitData } from "./telegram";

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000";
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
  createSuggestion: (body: { text: string; attachments: string[] }) =>
    request<{ suggestion: Suggestion }>("/api/suggestions", {
      method: "POST",
      body: JSON.stringify(body)
    })
};
