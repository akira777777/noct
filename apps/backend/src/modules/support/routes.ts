import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import {
  createSuggestionInputSchema,
  createSupportThreadInputSchema,
  supportMessageInputSchema
} from "@noct/contracts";
import {
  assertAdminTelegramUser,
  assertServiceRequest,
  resolveTelegramUser,
  TelegramInitDataError
} from "../auth/telegram.js";
import { createSuggestion, openSupportThread } from "./service.js";
import { nowIso } from "../../lib/clock.js";

export const supportRoutes: FastifyPluginAsync = async (app) => {
  app.post("/support/threads", async (request, reply) => {
    try {
      const user = resolveTelegramUser(request);
      const input = createSupportThreadInputSchema.parse(request.body);
      return { thread: await openSupportThread(app.store, user, input.orderId) };
    } catch (error) {
      if (error instanceof TelegramInitDataError) {
        reply.code(401);
        return { message: error.message };
      }

      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to open support thread." };
    }
  });

  app.post("/support/threads/:threadId/messages", async (request, reply) => {
    try {
      const user = resolveTelegramUser(request);
      const { threadId } = request.params as { threadId: string };
      const { text } = supportMessageInputSchema.parse(request.body);
      const thread = await app.store.findSupportThread(threadId);

      if (!thread || thread.userTelegramId !== user.telegramUserId) {
        reply.code(404);
        return { message: "Support thread not found." };
      }

      return {
        thread: await app.store.addSupportMessage(threadId, "user", user.telegramUserId, text)
      };
    } catch (error) {
      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to store support message." };
    }
  });

  app.post("/suggestions", async (request, reply) => {
    try {
      const user = resolveTelegramUser(request);
      const input = createSuggestionInputSchema.parse(request.body);
      return {
        suggestion: await createSuggestion(app.store, user, input.text, input.attachments)
      };
    } catch (error) {
      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to create suggestion." };
    }
  });

  app.post("/internal/support/threads", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const body = request.body as { telegramUserId: string; orderId: string | null };
      return {
        thread: await openSupportThread(
          app.store,
          {
            telegramUserId: body.telegramUserId,
            username: null,
            firstName: null,
            lastName: null
          },
          body.orderId
        )
      };
    } catch (error) {
      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to open support thread." };
    }
  });

  app.post("/internal/support/threads/:threadId/messages/user", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const { threadId } = request.params as { threadId: string };
      const body = request.body as { telegramUserId: string; text: string };
      return {
        thread: await app.store.addSupportMessage(threadId, "user", body.telegramUserId, body.text)
      };
    } catch (error) {
      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to store user message." };
    }
  });

  app.post("/internal/support/threads/:threadId/messages/admin", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const { threadId } = request.params as { threadId: string };
      const body = request.body as { adminChatId: string; text: string };
      const thread = await app.store.addSupportMessage(threadId, "admin", body.adminChatId, body.text);

      if (thread) {
        const notification = await app.store.enqueueNotification({
          id: randomUUID(),
          telegramUserId: thread.userTelegramId,
          type: "support_reply",
          message: `Manager replied in thread ${thread.id}: ${body.text}`,
          metadata: { threadId: thread.id },
          status: "pending",
          createdAt: nowIso()
        });

        await app.store.enqueueJob({
          type: "deliver_notification",
          payload: {
            notificationId: notification.id,
            telegramUserId: notification.telegramUserId,
            message: notification.message
          },
          dedupeKey: `deliver-notification:${notification.id}`
        });
      }

      return { thread };
    } catch (error) {
      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to store admin message." };
    }
  });

  app.get("/internal/support/threads", async (request, reply) => {
    try {
      assertServiceRequest(request);
      return { items: await app.store.listSupportThreads() };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.get("/admin/support/threads", async (request, reply) => {
    try {
      await assertAdminTelegramUser(request, app.store.isAdminUser);
      return { items: await app.store.listSupportThreads() };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Admin access required." };
    }
  });

  app.get("/admin/suggestions", async (request, reply) => {
    try {
      await assertAdminTelegramUser(request, app.store.isAdminUser);
      return { items: await app.store.listSuggestions() };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Admin access required." };
    }
  });

  app.post("/admin/support/threads/:threadId/reply", async (request, reply) => {
    try {
      const admin = await assertAdminTelegramUser(request, app.store.isAdminUser);
      const { threadId } = request.params as { threadId: string };
      const { text } = supportMessageInputSchema.parse(request.body);
      const thread = await app.store.addSupportMessage(threadId, "admin", admin.telegramUserId, text);

      if (!thread) {
        reply.code(404);
        return { message: "Support thread not found." };
      }

      const notification = await app.store.enqueueNotification({
        id: randomUUID(),
        telegramUserId: thread.userTelegramId,
        type: "support_reply",
        message: `Manager replied in thread ${thread.id}: ${text}`,
        metadata: { threadId: thread.id },
        status: "pending",
        createdAt: nowIso()
      });

      await app.store.enqueueJob({
        type: "deliver_notification",
        payload: {
          notificationId: notification.id,
          telegramUserId: notification.telegramUserId,
          message: notification.message
        },
        dedupeKey: `deliver-notification:${notification.id}`
      });

      await app.store.appendAuditLog({
        id: randomUUID(),
        actor: admin.telegramUserId,
        action: "admin_replied_support_thread",
        targetId: thread.id,
        createdAt: nowIso(),
        metadata: { threadId: thread.id }
      });

      return { thread };
    } catch (error) {
      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to reply to support thread." };
    }
  });
};
