import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyTelegramInitData } from "../src/modules/auth/telegram.js";

const signInitData = (botToken: string, fields: Record<string, string>) => {
  const dataCheckString = Object.entries(fields)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = createHmac("sha256", "WebAppData").update(botToken).digest();
  const hash = createHmac("sha256", secretKey).update(dataCheckString).digest("hex");

  return new URLSearchParams({
    ...fields,
    hash
  }).toString();
};

describe("verifyTelegramInitData", () => {
  it("accepts valid init data", () => {
    const botToken = "12345:token";
    const raw = signInitData(botToken, {
      auth_date: "1710000000",
      query_id: "AAEAAAE",
      user: JSON.stringify({
        id: 777,
        username: "alice",
        first_name: "Alice",
        last_name: "Tester"
      })
    });

    expect(verifyTelegramInitData(raw, botToken)).toEqual({
      telegramUserId: "777",
      username: "alice",
      firstName: "Alice",
      lastName: "Tester"
    });
  });

  it("rejects tampered init data", () => {
    const botToken = "12345:token";
    const raw = signInitData(botToken, {
      auth_date: "1710000000",
      query_id: "AAEAAAE",
      user: JSON.stringify({
        id: 777,
        username: "alice",
        first_name: "Alice"
      })
    }).replace("alice", "mallory");

    expect(() => verifyTelegramInitData(raw, botToken)).toThrowError(/hash mismatch/i);
  });
});
