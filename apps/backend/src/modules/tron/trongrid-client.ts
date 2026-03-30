import { env } from "../../config.js";

export type TronTransfer = {
  txId: string;
  from: string;
  to: string;
  amount: number;
  confirmations: number;
  observedAt: string;
};

type TronGridTransferItem = {
  transaction_id: string;
  from: string;
  to: string;
  value: string;
  block_timestamp: number;
  confirmed: boolean;
};

export const listUsdtTransfersForAddress = async (address: string): Promise<TronTransfer[]> => {
  if (address.startsWith("MOCKTRON_")) {
    return [];
  }

  const url = new URL(`${env.TRONGRID_API_URL}/v1/accounts/${address}/transactions/trc20`);
  url.searchParams.set("only_to", "true");
  url.searchParams.set("limit", "50");
  url.searchParams.set("contract_address", env.TRON_USDT_CONTRACT);

  const response = await fetch(url, {
    headers: {
      Accept: "application/json"
    }
  });

  if (!response.ok) {
    throw new Error(`TRONGrid request failed with ${response.status}.`);
  }

  const payload = (await response.json()) as { data?: TronGridTransferItem[] };

  return (payload.data ?? []).map((item) => ({
    txId: item.transaction_id,
    from: item.from,
    to: item.to,
    amount: Number(item.value) / 1_000_000,
    confirmations: item.confirmed ? 20 : 0,
    observedAt: new Date(item.block_timestamp).toISOString()
  }));
};
