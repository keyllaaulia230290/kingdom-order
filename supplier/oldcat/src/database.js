import "dotenv/config";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  throw new Error("SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi di .env.");
}

export const db = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false },
});

export async function rpc(name, args) {
  const { data, error } = await db.schema("rss").rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data;
}

export async function insertLog(level, message, orderId = null, orderCode = null) {
  const line = `[${new Date().toISOString()}] ${level} ${message}${orderId ? ` (order ${orderId})` : ""}`;
  console.log(line);
  try {
    const { error } = await db.schema("rss").from("oldcat_worker_logs").insert({
      level,
      message: String(message).slice(0, 1000),
      order_id: orderId,
      supplier_order_code: orderCode,
    });
    if (error) console.error("[oldcat log database error]", error.message);
  } catch (error) {
    console.error("[oldcat log database error]", error instanceof Error ? error.message : error);
  }
}

export async function setWorkerState(instanceId, values) {
  const { error } = await db.schema("rss").from("oldcat_worker_status")
    .update({ ...values, last_seen_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", 1).eq("instance_id", instanceId);
  if (error) throw new Error(`Worker heartbeat gagal: ${error.message}`);
}
