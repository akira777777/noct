import { createHash } from "node:crypto";
import { env } from "../../config.js";

let nextPoolIndex = 0;

export const allocateDepositAddress = (orderId: string) => {
  if (env.tronDepositAddressPool.length > 0) {
    const address = env.tronDepositAddressPool[nextPoolIndex % env.tronDepositAddressPool.length];
    nextPoolIndex += 1;
    return address;
  }

  const shortHash = createHash("sha256").update(orderId).digest("hex").slice(0, 24).toUpperCase();
  return `MOCKTRON_${shortHash}`;
};
