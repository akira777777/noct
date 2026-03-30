import { randomUUID } from "node:crypto";
import type { Suggestion, TelegramUser } from "@noct/contracts";
import type { BackendStore } from "../../domain/types.js";
import { nowIso } from "../../lib/clock.js";

export const openSupportThread = async (store: BackendStore, user: TelegramUser, orderId: string | null) => {
  await store.ensureUser(user);
  const thread = await store.openSupportThread(user.telegramUserId, orderId);

  await store.appendAuditLog({
    id: randomUUID(),
    actor: user.telegramUserId,
    action: "support_thread_opened",
    targetId: thread.id,
    createdAt: nowIso(),
    metadata: { orderId: orderId ?? "" }
  });

  return thread;
};

export const createSuggestion = async (
  store: BackendStore,
  user: TelegramUser,
  text: string,
  attachments: string[]
) => {
  await store.ensureUser(user);

  const suggestion: Suggestion = {
    id: randomUUID(),
    userTelegramId: user.telegramUserId,
    text,
    attachments,
    status: "new",
    createdAt: nowIso()
  };

  const created = await store.createSuggestion(suggestion);
  await store.appendAuditLog({
    id: randomUUID(),
    actor: user.telegramUserId,
    action: "product_suggestion_created",
    targetId: created.id,
    createdAt: nowIso(),
    metadata: { attachmentCount: String(attachments.length) }
  });

  return created;
};
