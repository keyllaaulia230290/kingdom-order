import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in .env");

export const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

export async function rpc(name, args) {
  const { data, error } = await db.schema("rss").rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data;
}

export async function insertLog(level, message, orderId = null, confirmation = null) {
  const safeMessage = String(message).slice(0, 1000);
  const line = `[${new Date().toISOString()}] ${level} ${safeMessage}${orderId ? ` (order ${orderId})` : ""}`;
  console.log(line);
  try {
    const { error } = await db.schema("rss").from("winkyshop_worker_logs").insert({ level, message: safeMessage, order_id: orderId, confirmation });
    if (error) console.error("[winkyshop log database error]", error.message);
  } catch (error) {
    console.error("[winkyshop log database error]", error instanceof Error ? error.message : error);
  }
}

export async function setWorkerState(instanceId, values) {
  const { error } = await db.schema("rss").from("winkyshop_worker_status").update({
    ...values, last_seen_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  }).eq("id", 1).eq("instance_id", instanceId);
  if (error) throw new Error(`Worker heartbeat failed: ${error.message}`);
}
