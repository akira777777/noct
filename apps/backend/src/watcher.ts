import { env } from "./config.js";
import { createServiceHeaders } from "./modules/auth/telegram.js";
import { listUsdtTransfersForAddress } from "./modules/tron/trongrid-client.js";

type ClaimedJob = {
  id: string;
  type: "scan_deposit_address" | "reconcile_payment";
  payload: Record<string, string>;
};

type InternalOrderPayload = {
  order: {
    id: string;
    status: string;
    depositAddress: string;
  };
};

const createHeaders = () => ({
  "Content-Type": "application/json",
  ...createServiceHeaders("watcher")
});

const apiUrl = (path: string) => `http://${env.API_HOST === "0.0.0.0" ? "127.0.0.1" : env.API_HOST}:${env.API_PORT}${path}`;

const fetchJson = async <T>(path: string, init?: RequestInit) => {
  const response = await fetch(apiUrl(path), init);
  if (!response.ok) {
    throw new Error(`Request failed for ${path}: ${response.status}`);
  }

  return (await response.json()) as T;
};

const handleScanJob = async (job: ClaimedJob) => {
  const orderId = job.payload.orderId;
  const depositAddress = job.payload.depositAddress;
  if (!orderId || !depositAddress) {
    throw new Error("Scan job missing orderId or depositAddress.");
  }

  const transfers = await listUsdtTransfersForAddress(depositAddress);
  for (const transfer of transfers) {
    await fetchJson("/api/internal/queue/jobs", {
      method: "POST",
      headers: createHeaders(),
      body: JSON.stringify({
        type: "reconcile_payment",
        txId: transfer.txId,
        dedupeKey: `reconcile:${transfer.txId}`,
        payload: {
          txId: transfer.txId,
          orderId,
          from: transfer.from,
          to: transfer.to,
          token: "USDT",
          network: "TRON",
          amount: String(transfer.amount),
          confirmations: String(transfer.confirmations),
          status: transfer.confirmations >= env.PAYMENT_CONFIRMATIONS_REQUIRED ? "confirmed" : "seen",
          observedAt: transfer.observedAt
        }
      })
    });
  }

  const latest = await fetchJson<InternalOrderPayload>(`/api/internal/orders/${orderId}`, {
    headers: createHeaders()
  });

  await fetchJson(`/api/internal/queue/jobs/${job.id}/complete`, {
    method: "POST",
    headers: createHeaders()
  });

  if (!["paid", "fulfilled", "cancelled", "expired"].includes(latest.order.status)) {
    await fetchJson("/api/internal/queue/jobs", {
      method: "POST",
      headers: createHeaders(),
      body: JSON.stringify({
        type: "scan_deposit_address",
        dedupeKey: `scan-order:${orderId}`,
        payload: {
          orderId,
          depositAddress
        },
        nextRunAt: new Date(Date.now() + env.TRON_WATCHER_POLL_MS).toISOString()
      })
    });
  }
};

const handleReconcileJob = async (job: ClaimedJob) => {
  await fetchJson(`/api/internal/orders/${job.payload.orderId}/payment-observations`, {
    method: "POST",
    headers: createHeaders(),
    body: JSON.stringify({
      ...job.payload,
      amount: Number(job.payload.amount),
      confirmations: Number(job.payload.confirmations)
    })
  });

  await fetchJson(`/api/internal/queue/jobs/${job.id}/complete`, {
    method: "POST",
    headers: createHeaders()
  });
};

const pollJobs = async () => {
  const [scanJobs, reconcileJobs] = await Promise.all([
    fetchJson<{ items: ClaimedJob[] }>("/api/internal/queue/jobs/scan_deposit_address?limit=10", {
      headers: createHeaders()
    }),
    fetchJson<{ items: ClaimedJob[] }>("/api/internal/queue/jobs/reconcile_payment?limit=20", {
      headers: createHeaders()
    })
  ]);

  for (const job of scanJobs.items) {
    try {
      await handleScanJob(job);
    } catch (error) {
      await fetchJson(`/api/internal/queue/jobs/${job.id}/fail`, {
        method: "POST",
        headers: createHeaders(),
        body: JSON.stringify({
          error: error instanceof Error ? error.message : "Scan job failed."
        })
      });
    }
  }

  for (const job of reconcileJobs.items) {
    try {
      await handleReconcileJob(job);
    } catch (error) {
      await fetchJson(`/api/internal/queue/jobs/${job.id}/fail`, {
        method: "POST",
        headers: createHeaders(),
        body: JSON.stringify({
          error: error instanceof Error ? error.message : "Reconcile job failed."
        })
      });
    }
  }
};

const loop = async () => {
  try {
    await pollJobs();
  } catch (error) {
    console.error("Watcher poll failed.", error);
  }

  setTimeout(() => {
    loop().catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
  }, env.TRON_WATCHER_POLL_MS);
};

loop().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
