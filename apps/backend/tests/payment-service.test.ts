import { describe, expect, it } from "vitest";
import { createInMemoryStore } from "../src/domain/store.js";
import { applyPaymentObservation, createOrderDraft } from "../src/modules/orders/service.js";

const createObservation = (overrides: Partial<Parameters<typeof applyPaymentObservation>[2]> = {}) => ({
  txId: crypto.randomUUID(),
  orderId: "",
  from: "TA",
  to: "TB",
  token: "USDT" as const,
  network: "TRON" as const,
  amount: 149,
  confirmations: 3,
  status: "confirmed" as const,
  observedAt: new Date().toISOString(),
  ...overrides
});

describe("applyPaymentObservation", () => {
  it("marks order paid after enough confirmed amount", () => {
    const store = createInMemoryStore();
    const product = store.listProducts()[0];
    const order = createOrderDraft(store, { telegramUserId: "1", username: null, firstName: null, lastName: null }, { productId: product.id, quantity: 1 });

    const result = applyPaymentObservation(
      store,
      order.id,
      createObservation({
        orderId: order.id,
        to: order.depositAddress,
        amount: order.amountUsd
      })
    );

    expect(result.order.status).toBe("paid");
    expect(result.order.paymentException).toBe("none");
    expect(result.notificationCreated).toBe(true);
  });

  it("keeps underpaid order pending review", () => {
    const store = createInMemoryStore();
    const product = store.listProducts()[0];
    const order = createOrderDraft(store, { telegramUserId: "1", username: null, firstName: null, lastName: null }, { productId: product.id, quantity: 1 });

    const result = applyPaymentObservation(
      store,
      order.id,
      createObservation({
        orderId: order.id,
        to: order.depositAddress,
        amount: order.amountUsd - 10
      })
    );

    expect(result.order.status).toBe("payment_seen");
    expect(result.order.paymentException).toBe("underpaid");
  });

  it("ignores duplicated transaction ids", () => {
    const store = createInMemoryStore();
    const product = store.listProducts()[0];
    const order = createOrderDraft(store, { telegramUserId: "1", username: null, firstName: null, lastName: null }, { productId: product.id, quantity: 1 });
    const observation = createObservation({
      orderId: order.id,
      to: order.depositAddress,
      amount: order.amountUsd
    });

    const first = applyPaymentObservation(store, order.id, observation);
    const second = applyPaymentObservation(store, order.id, observation);

    expect(first.observationStored).toBe(true);
    expect(second.observationStored).toBe(false);
    expect(store.listPaymentObservations(order.id)).toHaveLength(1);
  });
});
