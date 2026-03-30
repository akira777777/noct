import { useEffect, useState } from "react";
import type { Product, TelegramUser } from "@noct/contracts";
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
  expiresAt: string;
};

const botUsername = import.meta.env.VITE_BOT_USERNAME ?? "";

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
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to submit suggestion.");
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
      </main>
    </div>
  );
};
