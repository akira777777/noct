import { useEffect, useState } from "react";
import type { Order, Product, Suggestion, SupportThread, TelegramUser } from "@noct/contracts";
import { api } from "./lib/api";
import { bootTelegramWebApp } from "./lib/telegram";

type OrderResponse = {
  depositAddress: string;
  amountUsd: number;
  expiresAt: string;
};

type OrderSummary = {
  id: string;
  status: string;
  amountUsd: number;
  paymentException: string;
  paymentReviewStatus?: string;
  paymentReviewRequired?: boolean;
  lastConfirmedAmount?: number;
  expiresAt: string;
};

type AdminState = {
  enabled: boolean;
  orders: Order[];
  reviews: Array<{ orderId: string; reason: string; status: string; note: string | null }>;
  threads: SupportThread[];
  suggestions: Suggestion[];
  auditLogs: Array<{ id: string; actor: string; action: string; targetId: string; createdAt: string }>;
  depositAddresses: Array<{ id: string; address: string; state: string; assignedOrderId: string | null }>;
};

const botUsername = import.meta.env.VITE_BOT_USERNAME ?? "";

const defaultAdminState: AdminState = {
  enabled: false,
  orders: [],
  reviews: [],
  threads: [],
  suggestions: [],
  auditLogs: [],
  depositAddresses: []
};

export const App = () => {
  const [user, setUser] = useState<TelegramUser | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [quantity, setQuantity] = useState(1);
  const [orderResponse, setOrderResponse] = useState<OrderResponse | null>(null);
  const [latestOrderId, setLatestOrderId] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [suggestion, setSuggestion] = useState("");
  const [notice, setNotice] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [adminState, setAdminState] = useState<AdminState>(defaultAdminState);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const selectedProduct = products.find((product) => product.id === selectedProductId) ?? products[0] ?? null;

  const load = async () => {
    setLoading(true);
    try {
      bootTelegramWebApp();
      const [session, catalog, myOrders] = await Promise.all([
        api.bootstrapSession(),
        api.listProducts(),
        api.listOrders()
      ]);

      setUser(session.user);
      setProducts(catalog.items);
      setSelectedProductId((current) => current || catalog.items[0]?.id || "");
      setOrders(myOrders.items);

      try {
        const [adminOrders, adminThreads, adminSuggestions, auditLogs, depositAddresses] = await Promise.all([
          api.listAdminOrders(),
          api.listAdminSupportThreads(),
          api.listAdminSuggestions(),
          api.listAdminAuditLogs(),
          api.listDepositAddresses()
        ]);

        setAdminState({
          enabled: true,
          orders: adminOrders.items,
          reviews: adminOrders.reviews,
          threads: adminThreads.items,
          suggestions: adminSuggestions.items,
          auditLogs: auditLogs.items,
          depositAddresses: depositAddresses.items
        });
      } catch {
        setAdminState(defaultAdminState);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to load Mini App.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  const handleCreateOrder = async () => {
    if (!selectedProduct) {
      return;
    }

    try {
      const payload = await api.createOrder({
        productId: selectedProduct.id,
        quantity
      });

      setOrderResponse(payload.paymentInstruction);
      setLatestOrderId(payload.order.id);
      setNotice(`Order ${payload.order.id} created. Finish payment in the bot.`);
      const refreshedOrders = await api.listOrders();
      setOrders(refreshedOrders.items);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to create order.");
    }
  };

  const handleContactManager = async () => {
    try {
      await api.createSupportThread(latestOrderId);
      setNotice("Support thread created. Continue in the bot chat with the manager.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to contact manager.");
    }
  };

  const handleSuggestion = async () => {
    if (!suggestion.trim()) {
      setNotice("Enter a suggestion first.");
      return;
    }

    try {
      await api.createSuggestion({
        text: suggestion.trim(),
        attachments: []
      });
      setSuggestion("");
      setNotice("Suggestion sent to admins.");
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to submit suggestion.");
    }
  };

  const handleReview = async (orderId: string, status: "approved" | "rejected") => {
    try {
      await api.reviewPayment(orderId, {
        status,
        note: status === "approved" ? "Approved from admin dashboard." : "Rejected from admin dashboard."
      });
      setNotice(`Payment review for ${orderId} updated to ${status}.`);
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to update review.");
    }
  };

  const handleAdminReply = async (threadId: string) => {
    const text = replyDrafts[threadId]?.trim();
    if (!text) {
      setNotice("Enter a reply first.");
      return;
    }

    try {
      await api.replyToSupportThread(threadId, text);
      setReplyDrafts((current) => ({ ...current, [threadId]: "" }));
      setNotice(`Reply sent for support thread ${threadId}.`);
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to send admin reply.");
    }
  };

  if (loading) {
    return <div className="shell">Loading Mini App...</div>;
  }

  return (
    <div className="shell">
      <header className="hero">
        <p className="eyebrow">Noct Catalog</p>
        <h1>USDT TRC20 order funnel with mediated support</h1>
        <p className="lede">
          {user ? `Signed in as ${user.firstName ?? "Telegram user"} (${user.telegramUserId}).` : "Anonymous session."}
        </p>
        {notice ? <div className="notice">{notice}</div> : null}
      </header>

      <main className="grid">
        <section className="panel">
          <h2>Catalog</h2>
          <div className="product-list">
            {products.map((product) => (
              <button
                key={product.id}
                className={product.id === selectedProductId ? "product-card product-card--active" : "product-card"}
                onClick={() => setSelectedProductId(product.id)}
              >
                <span>{product.title}</span>
                <strong>{product.priceUsd} USDT</strong>
              </button>
            ))}
          </div>

          {selectedProduct ? (
            <div className="product-detail">
              <h3>{selectedProduct.title}</h3>
              <p>{selectedProduct.description}</p>
              <div className="inline-controls">
                <label>
                  Quantity
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={quantity}
                    onChange={(event) => setQuantity(Number(event.target.value))}
                  />
                </label>
                <button onClick={handleCreateOrder}>Order</button>
              </div>
            </div>
          ) : null}
        </section>

        <section className="panel">
          <h2>Payment</h2>
          {orderResponse ? (
            <div className="payment-card">
              <p>Pay outside the Mini App to stay Telegram-compliant.</p>
              <code>{orderResponse.depositAddress}</code>
              <p>{orderResponse.amountUsd} USDT on TRON</p>
              <p>Expires: {new Date(orderResponse.expiresAt).toLocaleString()}</p>
            </div>
          ) : (
            <p>Create an order to receive payment instructions.</p>
          )}

          <div className="actions">
            <button onClick={handleContactManager}>Contact manager</button>
            {botUsername ? (
              <a className="button-link" href={`https://t.me/${botUsername}`} target="_blank" rel="noreferrer">
                Open bot chat
              </a>
            ) : null}
          </div>

          <h3>Order status</h3>
          <div className="status-list">
            {orders.map((order) => (
              <div className="status-card" key={order.id}>
                <strong>{order.id}</strong>
                <span>{order.status}</span>
                <span>{order.amountUsd} USDT</span>
                <span>{order.paymentException !== "none" ? order.paymentException : "ok"}</span>
                <span>{order.paymentReviewRequired ? `review:${order.paymentReviewStatus}` : `confirmed:${order.lastConfirmedAmount ?? 0}`}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="panel panel--wide">
          <h2>Suggest a product</h2>
          <textarea
            placeholder="Suggest a new product or configuration."
            value={suggestion}
            onChange={(event) => setSuggestion(event.target.value)}
          />
          <div className="actions">
            <button onClick={handleSuggestion}>Send suggestion</button>
            <button onClick={() => load().catch(() => undefined)}>Refresh data</button>
          </div>
        </section>

        {adminState.enabled ? (
          <>
            <section className="panel panel--wide">
              <h2>Admin: Payment Reviews</h2>
              <div className="status-list">
                {adminState.reviews.map((review) => (
                  <div className="status-card" key={review.orderId}>
                    <strong>{review.orderId}</strong>
                    <span>{review.reason}</span>
                    <span>{review.status}</span>
                    <div className="actions">
                      <button onClick={() => handleReview(review.orderId, "approved")}>Approve</button>
                      <button onClick={() => handleReview(review.orderId, "rejected")}>Reject</button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel panel--wide">
              <h2>Admin: Support Threads</h2>
              <div className="status-list">
                {adminState.threads.map((thread) => (
                  <div className="status-card admin-thread" key={thread.id}>
                    <div>
                      <strong>{thread.id}</strong>
                      <p>User: {thread.userTelegramId}</p>
                      <p>Status: {thread.status}</p>
                      <p>Last: {thread.messages.at(-1)?.text ?? "No messages"}</p>
                    </div>
                    <div className="reply-box">
                      <textarea
                        placeholder="Reply to user"
                        value={replyDrafts[thread.id] ?? ""}
                        onChange={(event) =>
                          setReplyDrafts((current) => ({
                            ...current,
                            [thread.id]: event.target.value
                          }))
                        }
                      />
                      <button onClick={() => handleAdminReply(thread.id)}>Send reply</button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel panel--wide">
              <h2>Admin: Suggestions and Address Inventory</h2>
              <div className="grid">
                <div className="panel">
                  <h3>Suggestions</h3>
                  <div className="status-list">
                    {adminState.suggestions.map((item) => (
                      <div className="status-card" key={item.id}>
                        <strong>{item.userTelegramId}</strong>
                        <span>{item.text}</span>
                        <span>{item.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="panel">
                  <h3>Deposit Addresses</h3>
                  <div className="status-list">
                    {adminState.depositAddresses.map((item) => (
                      <div className="status-card" key={item.id}>
                        <strong>{item.address}</strong>
                        <span>{item.state}</span>
                        <span>{item.assignedOrderId ?? "unassigned"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="panel panel--wide">
              <h2>Admin: Audit Log</h2>
              <div className="status-list">
                {adminState.auditLogs.slice(0, 20).map((item) => (
                  <div className="status-card" key={item.id}>
                    <strong>{item.action}</strong>
                    <span>{item.actor}</span>
                    <span>{item.targetId}</span>
                    <span>{new Date(item.createdAt).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
};
