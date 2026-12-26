import type { SupabaseClient } from "@supabase/supabase-js";

type JualanRssOrder = { id?: string; orderNumber?: number; status?: string; [key: string]: unknown };
let cachedToken: string | null = null;

async function getToken() {
  if (cachedToken) return cachedToken;
  const username = process.env.JUALANRSS_USERNAME;
  const password = process.env.JUALANRSS_PASSWORD;
  if (!username || !password) throw new Error("Kredensial API JualanRSS belum dikonfigurasi.");
  const response = await fetch(`${process.env.JUALANRSS_API_URL || "https://jualanrss.com"}/api/v1/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ username, password }), cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  const token = result.token || result.data?.token || result.access_token;
  if (!response.ok || !token) throw new Error(result.message || `Login JualanRSS gagal (${response.status}).`);
  cachedToken = String(token);
  return cachedToken;
}

async function api(path: string, init: RequestInit = {}) {
  const token = await getToken();
  const response = await fetch(`${process.env.JUALANRSS_API_URL || "https://jualanrss.com"}${path}`, {
    ...init, cache: "no-store", headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers || {}) },
  });
  const result = await response.json().catch(() => ({}));
  if (response.status === 401) cachedToken = null;
  if (!response.ok) throw new Error(result.message || result.error || `JualanRSS API error ${response.status}: ${JSON.stringify(result)}`);
  return result;
}

export async function getJualanRssProfile() { return api("/api/v1/me"); }
export async function getJualanRssProducts() { return api("/api/v1/products"); }
export async function lookupJualanRssCoordinate(input: { kingdom: number; x: number; y: number; castleName?: string; guildTag?: string }) {
  return api("/api/v1/lookup-coordinate", { method: "POST", body: JSON.stringify(input) });
}

/**
 * Submits one paid AJRAGAMING order to the reseller API exactly once.
 * The giveaway/customer payment is separate: supplier Coin is deducted only here,
 * after the customer payment has already been confirmed.
 */
export async function submitPaidOrderToJualanRss(db: SupabaseClient, orderId: string) {
  const { data: order, error: readError } = await db.schema("rss").from("orders")
    .select("id,supplier,product_code,kingdom,x,y,guild,player_name,transaction_id,supplier_order_id,delivery_status")
    .eq("id", orderId).single();
  if (readError || !order) throw new Error(readError?.message || "Pesanan tidak ditemukan.");
  if (order.supplier && order.supplier !== "jualanrss") return { skipped: true, supplier: order.supplier };
  if (order.supplier_order_id) return { duplicate: true, supplierOrderId: order.supplier_order_id };
  const { data: transaction, error: transactionError } = await db.schema("rss").from("transactions")
    .select("payment_status").eq("id", order.transaction_id).single();
  if (transactionError || !transaction) throw new Error(transactionError?.message || "Transaksi pesanan tidak ditemukan.");
  if (transaction.payment_status !== "paid") throw new Error("Pesanan belum berstatus lunas; supplier tidak boleh dipanggil.");
  const { data: supplierSetting, error: supplierSettingError } = await db.schema("rss").from("supplier_settings")
    .select("is_active").eq("supplier", "jualanrss").maybeSingle();
  if (supplierSettingError) throw new Error("Status integrasi supplier tidak dapat diperiksa; pesanan tidak dikirim.");
  if (!supplierSetting?.is_active) return { skipped: true, supplier: "jualanrss", reason: "supplier_disabled" };

  let claimId = "";
  const { data: existingClaim, error: existingError } = await db.schema("rss").from("supplier_api_submissions")
    .select("id,status,supplier_order_id").eq("order_id", orderId).maybeSingle();
  if (existingError) throw new Error(`Gagal memeriksa status supplier: ${existingError.message}`);
  if (["submitted", "submitting", "completed"].includes(String(existingClaim?.status || ""))) {
    return { duplicate: true, supplierOrderId: existingClaim?.supplier_order_id || undefined, completed: existingClaim?.status === "completed" };
  }
  if (existingClaim) {
    // Any previous attempt is reconciled manually; never resubmit an ambiguous order.
    await db.schema("rss").from("orders").update({ delivery_status: "manual_review" }).eq("id", orderId);
    return { duplicate: true, manualReview: true };
  }
  const { data: claim, error: claimError } = await db.schema("rss").from("supplier_api_submissions")
    .insert({ order_id: orderId, status: "submitting" }).select("id").single();
  if (claimError) {
    if (claimError.code === "23505") return { duplicate: true };
    throw new Error(`Gagal mengunci pengiriman supplier: ${claimError.message}`);
  }
  claimId = claim.id;

  try {
    // Kirim identitas target lengkap, bukan hanya koordinat. Data guild/nickname
    // sudah disimpan terpisah di database RSS saat checkout.
    const guildTag = String(order.guild || "").trim();
    const playerName = String(order.player_name || "").trim();
    const fullTarget = `${guildTag}${playerName} K:${Number(order.kingdom)} X:${Number(order.x)} Y:${Number(order.y)}`.trim();
    const result = await api("/api/v1/orders", { method: "POST", body: JSON.stringify({
      packageCode: String(order.product_code),
      kingdom: Number(order.kingdom),
      x: Number(order.x),
      y: Number(order.y),
      // Extra target fields preserve the exact in-game identity for supplier display.
      target: fullTarget,
      castleName: playerName,
      playerName,
      guildTag,
    }) });
    const supplierOrder: JualanRssOrder = result.order || result.data?.order || result.data || result;
    const supplierId = String(supplierOrder.id || supplierOrder.orderNumber || "");
    if (!supplierId) throw new Error("JualanRSS menerima respons tetapi tidak mengembalikan ID/order number.");
    await db.schema("rss").from("supplier_api_submissions").update({ status: "submitted", supplier_order_id: supplierId, response: result, submitted_at: new Date().toISOString() }).eq("id", claimId);
    await db.schema("rss").from("orders").update({ supplier_order_id: supplierId, delivery_status: "queued" }).eq("id", orderId);
    await db.schema("rss").from("supplier_logs").insert({ order_id: orderId, event_type: "jualanrss_submitted", response: result });
    return { submitted: true, supplierOrderId: supplierId };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gagal mengirim order ke JualanRSS.";
    await db.schema("rss").from("supplier_api_submissions").update({ status: "failed", error_message: message }).eq("id", claimId);
    await db.schema("rss").from("orders").update({ delivery_status: "manual_review" }).eq("id", orderId);
    await db.schema("rss").from("supplier_logs").insert({ order_id: orderId, event_type: "jualanrss_submit_failed", response: { error: message } });
    throw error;
  }
}

export async function submitPaidTransactionToJualanRss(db: SupabaseClient, transactionId: string) {
  const { data, error } = await db.schema("rss").from("orders").select("id").eq("transaction_id", transactionId);
  if (error) throw error;
  const results = [];
  for (const order of data || []) {
    try { results.push(await submitPaidOrderToJualanRss(db, order.id)); }
    catch (error) { results.push({ failed: true, orderId: order.id, error: error instanceof Error ? error.message : "Supplier error" }); }
  }
  return results;
}

export async function getJualanRssOrder(id: string) {
  return api(`/api/v1/orders/${encodeURIComponent(id)}`);
}
