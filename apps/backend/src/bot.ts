import { Bot, InlineKeyboard, Keyboard } from "grammy";
import { env } from "./config.js";
import { createServiceHeaders } from "./modules/auth/telegram.js";

type OrderSummary = {
  id: string;
  status: string;
  amountUsd: number;
  expiresAt: string;
  paymentException: string;
  itemCount: number;
};

type SupportThread = {
  id: string;
  orderId: string | null;
};

type ClaimedJob = {
  id: string;
  payload: {
    notificationId?: string;
    telegramUserId?: string;
    message?: string;
  };
};

const pendingSupportByUser = new Map<string, string>();

const createApiHeaders = () => ({
  "Content-Type": "application/json",
  ...createServiceHeaders("bot")
});

const apiUrl = (path: string) => `http://${env.API_HOST === "0.0.0.0" ? "127.0.0.1" : env.API_HOST}:${env.API_PORT}${path}`;

const fetchJson = async <T>(path: string, init?: RequestInit) => {
  const response = await fetch(apiUrl(path), init);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed for ${path}.`);
  }

  return (await response.json()) as T;
};

const isAdmin = (telegramUserId: string) => env.adminChatIds.includes(telegramUserId);

const pollNotifications = async (bot: Bot) => {
  const payload = await fetchJson<{ items: ClaimedJob[] }>("/api/internal/queue/jobs/deliver_notification?limit=20", {
    headers: createApiHeaders()
  });

  for (const job of payload.items) {
    try {
      const telegramUserId = job.payload.telegramUserId;
      const message = job.payload.message;

      if (!telegramUserId || !message) {
        throw new Error("Notification job missing payload.");
      }

      await bot.api.sendMessage(telegramUserId, message);

      if (job.payload.notificationId) {
        await fetchJson(`/api/internal/notifications/${job.payload.notificationId}/delivered`, {
          method: "POST",
          headers: createApiHeaders()
        });
      }

      await fetchJson(`/api/internal/queue/jobs/${job.id}/complete`, {
        method: "POST",
        headers: createApiHeaders()
      });
    } catch (error) {
      await fetchJson(`/api/internal/queue/jobs/${job.id}/fail`, {
        method: "POST",
        headers: createApiHeaders(),
        body: JSON.stringify({
          error: error instanceof Error ? error.message : "Notification delivery failed."
        })
      });
    }
  }
};

const formatOrderLine = (order: OrderSummary) =>
  [
    `#${order.id}`,
    `status=${order.status}`,
    `amount=${order.amountUsd} USDT`,
    `items=${order.itemCount}`,
    order.paymentException !== "none" ? `exception=${order.paymentException}` : null
  ]
    .filter(Boolean)
    .join(" | ");

const createStartKeyboard = () =>
  new Keyboard()
    .webApp("Catalog", env.TELEGRAM_MINI_APP_URL)
    .row()
    .text("/status")
    .text("/support")
    .resized();

const getSenderId = (from: { id: number } | undefined) => (from ? String(from.id) : null);

const createBot = () => {
  if (!env.TELEGRAM_BOT_TOKEN) {
    throw new Error("TELEGRAM_BOT_TOKEN is required to run the bot.");
  }

  const bot = new Bot(env.TELEGRAM_BOT_TOKEN);

  bot.command("start", async (ctx) => {
    await ctx.reply("Catalog and payment gateway ready. Open the Mini App or check your orders.", {
      reply_markup: createStartKeyboard()
    });
  });

  bot.command("status", async (ctx) => {
    const senderId = getSenderId(ctx.from);
    if (!senderId) {
      await ctx.reply("Unable to resolve Telegram user.");
      return;
    }

    const payload = await fetchJson<{ items: OrderSummary[] }>(`/api/internal/users/${senderId}/orders`, {
      headers: createApiHeaders()
    });

    if (payload.items.length === 0) {
      await ctx.reply("No orders found yet. Open the catalog and create your first order.");
      return;
    }

    for (const order of payload.items) {
      const keyboard = new InlineKeyboard().text("Contact manager", `contact_manager:${order.id}`);
      await ctx.reply(formatOrderLine(order), {
        reply_markup: keyboard
      });
    }
  });

  bot.command("support", async (ctx) => {
    const senderId = getSenderId(ctx.from);
    if (!senderId) {
      await ctx.reply("Unable to resolve Telegram user.");
      return;
    }

    const payload = await fetchJson<{ thread: SupportThread }>("/api/internal/support/threads", {
      method: "POST",
      headers: createApiHeaders(),
      body: JSON.stringify({
        telegramUserId: senderId,
        orderId: null
      })
    });

    pendingSupportByUser.set(senderId, payload.thread.id);
    await ctx.reply("Support thread opened. Send your message and it will be relayed to the manager.");
  });

  bot.command("tickets", async (ctx) => {
    const senderId = getSenderId(ctx.from);
    if (!senderId || !isAdmin(senderId)) {
      await ctx.reply("Admin only.");
      return;
    }

    const payload = await fetchJson<{
      items: Array<{ id: string; orderId: string | null; status: string; userTelegramId: string }>;
    }>("/api/internal/support/threads", {
      headers: createApiHeaders()
    });

    const lines = payload.items
      .slice(0, 10)
      .map((thread) => `${thread.id} | user=${thread.userTelegramId} | order=${thread.orderId ?? "-"} | status=${thread.status}`);
    await ctx.reply(lines.length > 0 ? lines.join("\n") : "No support threads.");
  });

  bot.command("reply", async (ctx) => {
    const senderId = getSenderId(ctx.from);
    if (!senderId || !isAdmin(senderId)) {
      await ctx.reply("Admin only.");
      return;
    }

    const match = ctx.match?.trim();
    if (!match) {
      await ctx.reply("Usage: /reply <threadId> <message>");
      return;
    }

    const [threadId, ...messageParts] = match.split(" ");
    const text = messageParts.join(" ").trim();
    if (!threadId || !text) {
      await ctx.reply("Usage: /reply <threadId> <message>");
      return;
    }

    await fetchJson(`/api/internal/support/threads/${threadId}/messages/admin`, {
      method: "POST",
      headers: createApiHeaders(),
      body: JSON.stringify({
        adminChatId: senderId,
        text
      })
    });

    await ctx.reply(`Reply forwarded to thread ${threadId}.`);
  });

  bot.callbackQuery(/contact_manager:(.+)/, async (ctx) => {
    const senderId = getSenderId(ctx.from);
    if (!senderId) {
      await ctx.answerCallbackQuery({
        text: "Unable to resolve Telegram user."
      });
      return;
    }

    const orderId = ctx.match[1];
    const payload = await fetchJson<{ thread: SupportThread }>("/api/internal/support/threads", {
      method: "POST",
      headers: createApiHeaders(),
      body: JSON.stringify({
        telegramUserId: senderId,
        orderId
      })
    });

    pendingSupportByUser.set(senderId, payload.thread.id);
    await ctx.answerCallbackQuery();
    await ctx.reply(`Support thread opened for order ${orderId}. Send your message.`);
  });

  bot.on("message:text", async (ctx, next) => {
    if (ctx.message.text.startsWith("/")) {
      return next();
    }

    const senderId = getSenderId(ctx.from);
    if (!senderId) {
      return next();
    }

    const threadId = pendingSupportByUser.get(senderId);
    if (!threadId) {
      return next();
    }

    await fetchJson(`/api/internal/support/threads/${threadId}/messages/user`, {
      method: "POST",
      headers: createApiHeaders(),
      body: JSON.stringify({
        telegramUserId: senderId,
        text: ctx.message.text
      })
    });

    await ctx.reply("Message relayed to the manager.");
  });

  setInterval(() => {
    pollNotifications(bot).catch((error) => {
      console.error(error);
    });
  }, 5000);

  return bot;
};

const bot = createBot();

bot.start().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
