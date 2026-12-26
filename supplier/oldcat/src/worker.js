import { randomUUID } from "node:crypto";
import { rpc, setWorkerState } from "./database.js";
import { createLogger } from "./logger.js";
import { placeOldcatOrder } from "./browser.js";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pollMs = Math.max(2000, Number(process.env.OLDCAT_POLL_MS || 5000));
const instanceId = randomUUID();
let stopping = false;

export function requestStop() { stopping = true; }

async function processClaim(claimed) {
  const order = claimed.order;
  const orderId = String(order.id);
  const voucherId = String(order.voucher_id);
  const voucher = { id: voucherId, code: String(order.voucher_code) };
  const logger = createLogger(orderId);
  let placementStarted = false;
  try {
    await logger.info(`Order claimed; matching ${order.product_code} voucher reserved`);
    await setWorkerState(instanceId, { chromium_status: "launching", current_order_id: orderId });
    const result = await placeOldcatOrder(order, voucher, {
      logger,
      onChromium: async (status) => setWorkerState(instanceId, { chromium_status: status, current_order_id: orderId }),
      onBeforePlace: async () => {
        const begun = await rpc("begin_oldcat_placement", { p_order_id: orderId, p_instance_id: instanceId });
        if (!begun) throw new Error("Order berubah sebelum PLACE ORDER; worker tidak mengirim pesanan.");
      },
      onConfirmed: async (orderCode) => {
        const complete = await rpc("complete_oldcat_order", {
          p_order_id: orderId,
          p_voucher_id: voucherId,
          p_instance_id: instanceId,
          p_order_code: orderCode,
        });
        if (!complete?.success) throw new Error(`Order Code terbaca tetapi gagal disimpan (${complete?.reason || "database"}).`);
        await logger.success(`Order Code saved: ${orderCode}`, orderCode);
        await logger.success("Voucher status updated: Used");
      },
    });
    placementStarted = result.placementStarted;
  } catch (error) {
    const message = error instanceof Error ? error.message : "OldCat worker gagal memproses pesanan.";
    placementStarted = placementStarted || Boolean(error?.placementStarted);
    await logger.error(message);
    const failed = await rpc("fail_oldcat_order", {
      p_order_id: orderId,
      p_voucher_id: voucherId,
      p_instance_id: instanceId,
      p_error: message,
      p_release_voucher: !placementStarted,
    }).catch((rpcError) => {
      console.error("Could not mark OldCat order for manual review:", rpcError.message);
      return null;
    });
    if (!failed?.success) await logger.error("Gagal menyimpan status manual review; voucher tetap ditahan agar tidak dipakai ulang.");
  } finally {
    await setWorkerState(instanceId, { chromium_status: "stopped", current_order_id: null }).catch((error) => {
      console.error("Worker status update failed:", error.message);
    });
  }
}

export async function runWorker() {
  const started = await rpc("start_oldcat_worker", { p_instance_id: instanceId });
  if (!started) throw new Error("Worker OldCat lain masih online. Pastikan hanya satu proses worker aktif.");
  const logger = createLogger();
  await logger.info("Worker started");
  await logger.info("Worker ready and waiting for paid RSS SLOW orders");
  const heartbeat = setInterval(() => {
    void setWorkerState(instanceId, {}).catch((error) => console.error("Worker heartbeat failed:", error.message));
  }, 15000);
  heartbeat.unref?.();
  try {
    while (!stopping) {
      try {
        const claim = await rpc("claim_oldcat_order", { p_instance_id: instanceId });
        if (claim?.success && claim.order) {
          await processClaim(claim);
        } else {
          if (claim?.reason === "NO_MATCHING_VOUCHER") {
            console.log(`[${new Date().toISOString()}] INFO Paid OldCat order ${claim.order_id} waits for a matching unused voucher`);
          }
          await pause(pollMs);
        }
      } catch (error) {
        await logger.error(`Worker loop error; continuing after delay: ${error instanceof Error ? error.message : "unknown error"}`);
        await setWorkerState(instanceId, { chromium_status: "stopped", current_order_id: null }).catch(() => {});
        await pause(Math.max(pollMs, 10000));
      }
    }
  } finally {
    clearInterval(heartbeat);
    await setWorkerState(instanceId, { is_running: false, chromium_status: "stopped", current_order_id: null }).catch(() => {});
    await logger.info("Worker stopped");
  }
}
