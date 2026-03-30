import type { FastifyPluginAsync } from "fastify";
import {
  createOrderInputSchema,
  paymentObservationSchema,
  paymentReviewInputSchema,
  updateOrderStatusInputSchema
} from "@noct/contracts";
import {
  assertAdminTelegramUser,
  assertServiceRequest,
  resolveTelegramUser,
  TelegramInitDataError
} from "../auth/telegram.js";
import {
  applyPaymentObservation,
  createOrderDraft,
  getUserOrderSummaries,
  reviewPaymentException
} from "./service.js";

export const orderRoutes: FastifyPluginAsync = async (app) => {
  app.post("/orders", async (request, reply) => {
    try {
      const user = resolveTelegramUser(request);
      const input = createOrderInputSchema.parse(request.body);
      const order = await createOrderDraft(app.store, user, input);

      return {
        order,
        paymentInstruction: {
          orderId: order.id,
          depositAddress: order.depositAddress,
          amountUsd: order.amountUsd,
          network: order.network,
          token: order.token,
          expiresAt: order.expiresAt
        }
      };
    } catch (error) {
      if (error instanceof TelegramInitDataError) {
        reply.code(401);
        return { message: error.message };
      }

      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to create order." };
    }
  });

  app.get("/orders/me", async (request, reply) => {
    try {
      const user = resolveTelegramUser(request);
      return {
        items: await getUserOrderSummaries(app.store, user.telegramUserId)
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.get("/orders/:orderId", async (request, reply) => {
    try {
      const user = resolveTelegramUser(request);
      const { orderId } = request.params as { orderId: string };
      const order = await app.store.findOrder(orderId);

      if (!order || order.userTelegramId !== user.telegramUserId) {
        reply.code(404);
        return { message: "Order not found." };
      }

      return {
        order,
        observations: await app.store.listPaymentObservations(order.id),
        review: await app.store.findPaymentReview(order.id)
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.get("/internal/orders/pending-payments", async (request, reply) => {
    try {
      assertServiceRequest(request);
      return { items: await app.store.listPendingOrders() };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.post("/internal/orders/:orderId/payment-observations", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const { orderId } = request.params as { orderId: string };
      const observation = paymentObservationSchema.parse(request.body);
      return await applyPaymentObservation(app.store, orderId, observation);
    } catch (error) {
      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to store payment observation." };
    }
  });

  app.get("/internal/users/:telegramUserId/orders", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const { telegramUserId } = request.params as { telegramUserId: string };
      return {
        items: await getUserOrderSummaries(app.store, telegramUserId)
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.get("/internal/orders/:orderId", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const { orderId } = request.params as { orderId: string };
      const order = await app.store.findOrder(orderId);

      if (!order) {
        reply.code(404);
        return { message: "Order not found." };
      }

      return {
        order,
        observations: await app.store.listPaymentObservations(orderId),
        review: await app.store.findPaymentReview(orderId)
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Unauthorized." };
    }
  });

  app.patch("/internal/orders/:orderId/status", async (request, reply) => {
    try {
      assertServiceRequest(request);
      const { orderId } = request.params as { orderId: string };
      const { status } = updateOrderStatusInputSchema.parse(request.body);
      const order = await app.store.findOrder(orderId);

      if (!order) {
        reply.code(404);
        return { message: "Order not found." };
      }

      return {
        order: await app.store.updateOrder({ ...order, status })
      };
    } catch (error) {
      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to update order." };
    }
  });

  app.get("/admin/orders", async (request, reply) => {
    try {
      await assertAdminTelegramUser(request, app.store.isAdminUser);
      const reviews = await app.store.listPaymentReviews();
      return {
        items: await app.store.listPendingOrders(),
        reviews
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Admin access required." };
    }
  });

  app.get("/admin/payment-reviews", async (request, reply) => {
    try {
      await assertAdminTelegramUser(request, app.store.isAdminUser);
      return {
        items: await app.store.listPaymentReviews()
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Admin access required." };
    }
  });

  app.patch("/admin/payment-reviews/:orderId", async (request, reply) => {
    try {
      const admin = await assertAdminTelegramUser(request, app.store.isAdminUser);
      const { orderId } = request.params as { orderId: string };
      const body = paymentReviewInputSchema.parse(request.body);
      return await reviewPaymentException(app.store, orderId, admin.telegramUserId, body.status, body.note);
    } catch (error) {
      reply.code(400);
      return { message: error instanceof Error ? error.message : "Unable to review payment exception." };
    }
  });

  app.get("/admin/deposit-addresses", async (request, reply) => {
    try {
      await assertAdminTelegramUser(request, app.store.isAdminUser);
      return {
        items: await app.store.listDepositAddresses()
      };
    } catch (error) {
      reply.code(401);
      return { message: error instanceof Error ? error.message : "Admin access required." };
    }
  });
};
