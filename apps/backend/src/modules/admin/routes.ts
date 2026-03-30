import type { FastifyPluginAsync } from "fastify";
import { assertAdminTelegramUser, assertServiceRequest } from "../auth/telegram.js";

export const adminRoutes: FastifyPluginAsync = async (app) => {
  app.get("/internal/notifications/pending", async (request, reply) => {
    try {
      assertServiceRequest(request);
      return {
        items: await app.store.listPendingNotifications()
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.post("/internal/notifications/:notificationId/delivered", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const { notificationId } = request.params as { notificationId: string };
      return {
        notification: await app.store.markNotificationDelivered(notificationId)
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.post("/internal/notifications/:notificationId/failed", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const { notificationId } = request.params as { notificationId: string };
      return {
        notification: await app.store.markNotificationFailed(notificationId)
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.get("/internal/audit-logs", async (request, reply) => {
    try {
      assertServiceRequest(request);
      return {
        items: await app.store.listAuditLogs()
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.get("/internal/queue/jobs/:jobType", async (request, reply) => {
    try {
      const workerId = assertServiceRequest(request);
      const { jobType } = request.params as { jobType: "deliver_notification" | "scan_deposit_address" | "reconcile_payment" };
      const limit =
        typeof request.query === "object" && request.query && "limit" in request.query
          ? Number((request.query as { limit?: string }).limit ?? 10)
          : 10;
      return {
        items: await app.store.claimJobs([jobType], workerId, limit)
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.post("/internal/queue/jobs", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const body = request.body as {
        type: "deliver_notification" | "scan_deposit_address" | "reconcile_payment";
        payload: Record<string, string>;
        dedupeKey?: string;
        nextRunAt?: string;
      };
      return {
        job: await app.store.enqueueJob(body)
      };
    } catch (error) {
      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to enqueue job." };
    }
  });

  app.post("/internal/queue/jobs/:jobId/complete", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const { jobId } = request.params as { jobId: string };
      await app.store.completeJob(jobId);
      return { ok: true };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.post("/internal/queue/jobs/:jobId/fail", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const { jobId } = request.params as { jobId: string };
      const body = request.body as { error?: string };
      await app.store.failJob(jobId, body.error ?? "Unknown worker error.");
      return { ok: true };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.get("/admin/audit-logs", async (request, reply) => {
    try {
      await assertAdminTelegramUser(request, app.store.isAdminUser);
      return {
        items: await app.store.listAuditLogs()
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Admin access required." };
    }
  });
};
