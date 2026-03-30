import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";
import { z } from "zod";

const __dirname = dirname(fileURLToPath(import.meta.url));
loadEnv({
  path: resolve(__dirname, "../../../.env")
});

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_HOST: z.string().default("0.0.0.0"),
  API_PORT: z.coerce.number().int().positive().default(3000),
  INTERNAL_API_BASE_URL: z.string().default(""),
  ALLOW_DEV_AUTH: z
    .union([z.boolean(), z.string()])
    .default("true")
    .transform((value) => value === true || value === "true"),
  DEV_TELEGRAM_USER_ID: z.string().default("10001"),
  INTERNAL_API_KEY: z.string().default("change-me"),
  SERVICE_SHARED_SECRET: z.string().default(""),
  TELEGRAM_BOT_TOKEN: z.string().default(""),
  TELEGRAM_MINI_APP_URL: z.string().url().default("http://localhost:5173"),
  TELEGRAM_BOT_USERNAME: z.string().default(""),
  ORDER_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  PAYMENT_CONFIRMATIONS_REQUIRED: z.coerce.number().int().positive().default(3),
  TRONGRID_API_URL: z.string().url().default("https://api.trongrid.io"),
  TRON_USDT_CONTRACT: z.string().default("TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj"),
  TRON_WATCHER_POLL_MS: z.coerce.number().int().positive().default(15000),
  TRON_DEPOSIT_ADDRESS_POOL: z.string().default(""),
  TRON_SHARED_STAGING_ADDRESS: z.string().default(""),
  ADMIN_CHAT_IDS: z.string().default("")
});

const parsed = envSchema.parse(process.env);

export const env = {
  ...parsed,
  internalApiBaseUrl:
    parsed.INTERNAL_API_BASE_URL.trim().length > 0
      ? parsed.INTERNAL_API_BASE_URL.trim().replace(/\/+$/, "")
      : `http://${parsed.API_HOST === "0.0.0.0" ? "127.0.0.1" : parsed.API_HOST}:${parsed.API_PORT}`,
  adminChatIds: parsed.ADMIN_CHAT_IDS.split(",").map((item) => item.trim()).filter(Boolean),
  tronDepositAddressPool: parsed.TRON_DEPOSIT_ADDRESS_POOL.split(",")
    .map((item) => item.trim())
    .filter(Boolean)
};
