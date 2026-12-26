import { randomUUID } from "node:crypto";
import { rpc, setWorkerState } from "./database.js";
import { createLogger } from "./logger.js";
import { redeemWinkyshopOrder } from "./browser.js";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pollMs = Math.max(2000, Number(process.env.WINKYSHOP_POLL_MS || 5000));
const instanceId = randomUUID();
let stopping = false;
export function requestStop() { stopping = true; }

async function processClaim(claimed) {
  const order = claimed.order;
  const orderId = String(order.id);
  const voucherId = String(order.voucher_id);
  const voucher = { id: voucherId, code: String(order.voucher_code) };
  const logger = createLogger(orderId);
  let redeemClicked = false;
  try {
    await logger.info(`Order claimed for RSS FAST package ${order.product_code}; voucher reserved`);
    await setWorkerState(instanceId, { chromium_status: "launching", current_order_id: orderId });
    const result = await redeemWinkyshopOrder(order, voucher, {
      logger,
      onChromium: async (status) => setWorkerState(instanceId, { chromium_status: status, current_order_id: orderId }),
      onBeforeRedeem: async () => {
        const begun = await rpc("begin_winkyshop_redeem", { p_order_id: orderId, p_instance_id: instanceId });
        if (!begun) throw new Error("Order state changed before Redeem Now; submit was not started.");
        redeemClicked = true;
      },
    });
    redeemClicked = redeemClicked || result.redeemClicked;
    const complete = await rpc("complete_winkyshop_order", { p_order_id: orderId, p_voucher_id: voucherId, p_instance_id: instanceId, p_confirmation: result.confirmation });
    if (!complete?.success) throw new Error(`Supplier confirmed dispatch but database update failed (${complete?.reason || "unknown"}).`);
    await logger.success("Order marked as forwarded to WinkyShop; voucher marked Used", result.confirmation);
  } catch (error) {
    const message = error instanceof Error ? error.message : "WinkyShop worker failed to process this order.";
    redeemClicked = redeemClicked || Boolean(error?.redeemClicked);
    await logger.error(message);
    const failed = await rpc("fail_winkyshop_order", { p_order_id: orderId, p_voucher_id: voucherId, p_instance_id: instanceId,
      p_error: message, p_release_voucher: !redeemClicked }).catch((rpcError) => {
      console.error("Could not update WinkyShop order state:", rpcError instanceof Error ? rpcError.message : rpcError);
      return null;
    });
    if (!failed?.success) await logger.error("Could not save final order state; reserved voucher remains protected for admin review.");
  } finally {
    await setWorkerState(instanceId, { chromium_status: "stopped", current_order_id: null }).catch((error) => {
      console.error("Worker status reset failed:", error instanceof Error ? error.message : error);
    });
  }
}

export async function runWorker() {
  const started = await rpc("start_winkyshop_worker", { p_instance_id: instanceId });
  if (!started) throw new Error("Another WinkyShop worker is still online. Stop the other process before starting this one.");
  const logger = createLogger();
  await logger.info("Worker started");
  await logger.info("Worker ready and waiting for paid RSS FAST orders");
  const heartbeat = setInterval(() => {
    void setWorkerState(instanceId, {}).catch((error) => console.error("Worker heartbeat failed:", error instanceof Error ? error.message : error));
  }, 15000);
  heartbeat.unref?.();
  try {
    while (!stopping) {
      try {
        const claim = await rpc("claim_winkyshop_order", { p_instance_id: instanceId });
        if (claim?.success && claim.order) await processClaim(claim);
        else await pause(pollMs);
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
