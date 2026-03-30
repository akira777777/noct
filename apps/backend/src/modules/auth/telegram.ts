import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { TelegramUser } from "@noct/contracts";
import { env } from "../../config.js";

export class TelegramInitDataError extends Error {}

const parseInitData = (rawInitData: string) => {
  const params = new URLSearchParams(rawInitData);
  const entries = Array.from(params.entries());
  const hash = params.get("hash");

  if (!hash) {
    throw new TelegramInitDataError("Telegram init data is missing hash.");
  }

  const dataCheckString = entries
    .filter(([key]) => key !== "hash")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  return { params, hash, dataCheckString };
};

export const verifyTelegramInitData = (rawInitData: string, botToken: string): TelegramUser => {
  const { params, hash, dataCheckString } = parseInitData(rawInitData);
  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const computedHash = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  if (computedHash !== hash) {
    throw new TelegramInitDataError("Telegram init data hash mismatch.");
  }

  const userPayload = params.get("user");
  if (!userPayload) {
    throw new TelegramInitDataError("Telegram init data is missing user payload.");
  }

  const user = JSON.parse(userPayload) as {
    id: number;
    username?: string;
    first_name?: string;
    last_name?: string;
  };

  return {
    telegramUserId: String(user.id),
    username: user.username ?? null,
    firstName: user.first_name ?? null,
    lastName: user.last_name ?? null
  };
};

const extractInitData = (request: FastifyRequest) => {
  const authHeader = request.headers.authorization;
  if (authHeader?.startsWith("tma ")) {
    return authHeader.slice(4);
  }

  if (typeof request.headers["x-telegram-init-data"] === "string") {
    return request.headers["x-telegram-init-data"];
  }

  return null;
};

export const resolveTelegramUser = (request: FastifyRequest): TelegramUser => {
  const initData = extractInitData(request);

  if (initData) {
    return verifyTelegramInitData(initData, env.TELEGRAM_BOT_TOKEN);
  }

  if (!env.ALLOW_DEV_AUTH) {
    throw new TelegramInitDataError("Telegram auth is required.");
  }

  const devUserId =
    typeof request.headers["x-dev-telegram-user-id"] === "string"
      ? request.headers["x-dev-telegram-user-id"]
      : env.DEV_TELEGRAM_USER_ID;

  return {
    telegramUserId: devUserId,
    username: "dev-user",
    firstName: "Dev",
    lastName: "Mode"
  };
};

export const assertInternalApiKey = (request: FastifyRequest) => {
  const internalKey = request.headers["x-internal-api-key"];
  if (internalKey !== env.INTERNAL_API_KEY) {
    throw new TelegramInitDataError("Invalid internal API key.");
  }
};

const buildServiceToken = (serviceName: string) =>
  createHmac("sha256", env.SERVICE_SHARED_SECRET || env.INTERNAL_API_KEY).update(serviceName).digest("hex");

export const createServiceHeaders = (serviceName: string) => ({
  "x-service-name": serviceName,
  "x-service-token": buildServiceToken(serviceName)
});

export const assertServiceRequest = (request: FastifyRequest) => {
  const serviceName = typeof request.headers["x-service-name"] === "string" ? request.headers["x-service-name"] : null;
  const serviceToken = typeof request.headers["x-service-token"] === "string" ? request.headers["x-service-token"] : null;

  if (serviceName && serviceToken) {
    const expected = buildServiceToken(serviceName);
    const isValid =
      expected.length === serviceToken.length &&
      timingSafeEqual(Buffer.from(expected), Buffer.from(serviceToken));

    if (!isValid) {
      throw new TelegramInitDataError("Invalid service token.");
    }

    return serviceName;
  }

  assertInternalApiKey(request);
  return "legacy-internal";
};

export const assertAdminTelegramUser = async (
  request: FastifyRequest,
  isAdminUser: (telegramUserId: string) => Promise<boolean>
) => {
  const user = resolveTelegramUser(request);
  const allowed = await isAdminUser(user.telegramUserId);

  if (!allowed) {
    throw new TelegramInitDataError("Admin access required.");
  }

  return user;
};
