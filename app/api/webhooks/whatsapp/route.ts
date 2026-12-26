import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { normalizeWhatsAppPhone, sendWhatsAppButtons, sendWhatsAppList, sendWhatsAppText, verifyBaileysWebhook } from "@/lib/whatsapp-cloud";
import { submitPaidOrderToJualanRss } from "@/lib/jualanrss";
import { resolveNewOrderSupplier } from "@/lib/supplier-routing";
import { createKipayTransaction, kipayQrPath } from "@/lib/kipay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const money = (value: number) => `Rp${value.toLocaleString("id-ID")}`;
type JsonRecord = Record<string, unknown>;
type Context = { range?: number; productCode?: string; productName?: string; amount?: number; transactionId?: string; orderNumber?: string; customerName?: string; supplierOrderId?: string; supplier?: "jualanrss" | "oldcat" };

export async function GET() { return NextResponse.json({ provider: "BAILEYS", status: "webhook-ready" }); }

export async function POST(request: Request) {
  if (!verifyBaileysWebhook(request)) return NextResponse.json({ error: "Invalid webhook secret" }, { status: 401 });
  let payload: JsonRecord;
  try { payload = await request.json() as JsonRecord; } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
  if (payload.event === "session.status") return NextResponse.json({ received: true });
  if (payload.event && payload.event !== "message") return NextResponse.json({ received: true, ignored: true });
  const incomingValue = payload.payload || payload.data || payload;
  const incomingMessage = incomingValue && typeof incomingValue === "object"
    ? incomingValue as JsonRecord
    : {};
  if (incomingMessage?.fromMe || String(incomingMessage?.from || "").endsWith("@g.us") || String(incomingMessage?.from || "").includes("status@")) return NextResponse.json({ received: true, ignored: true });
  const db = getSupabaseAdmin();
  for (const message of [incomingMessage]) {
  const rawFrom = String(message.from || message.chatId || "").replace(/@c\.us$|@s\.whatsapp\.net$/g, "");
  let waId: string;
  try {
    if (!rawFrom || String(message.from || "").endsWith("@lid")) {
      return NextResponse.json({ error: "Nomor pengirim tidak dapat dipetakan dengan aman." }, { status: 422 });
    }
    waId = normalizeWhatsAppPhone(rawFrom);
    if (!/^62\d{8,13}$/.test(waId)) throw new Error("invalid phone");
  } catch {
    return NextResponse.json({ error: "Format nomor pengirim tidak valid." }, { status: 422 });
  }
  const messageIdData = message.id && typeof message.id === "object"
    ? message.id as JsonRecord
    : {};
  const keyData = message.key && typeof message.key === "object"
    ? message.key as JsonRecord
    : {};
  const messageId = String(messageIdData._serialized || message.id || keyData.id || `${waId}-${Date.now()}`);
  if (!messageId) continue;
    const { error: eventError } = await db.from("whatsapp_inbound_events").insert({
      provider_message_id: messageId, wa_id: waId, message_type: String(message.type || "unknown"), payload: message,
    });
    if (eventError?.code === "23505") continue;
    if (eventError) { console.error("WhatsApp inbound event insert failed", eventError.message); continue; }

    const textData = message.text && typeof message.text === "object"
      ? message.text as JsonRecord
      : {};
    const dataData = message._data && typeof message._data === "object"
      ? message._data as JsonRecord
      : {};
    const incomingText = String(message.body || textData.body || message.caption || "").trim();
    const profileName = String(dataData.notifyName || message.pushName || "Pelanggan WhatsApp").slice(0, 80);
    const { data: current } = await db.from("whatsapp_conversations").select("id,state,context,is_human_handoff").eq("wa_id", waId).maybeSingle();
    const state = String(current?.state || "idle");
    let selectedId = incomingText;
    if (/^1$/.test(incomingText)) selectedId = state === "await_service" ? "order_rss" : state === "await_range" ? "range:1" : incomingText;
    if (/^2$/.test(incomingText)) selectedId = state === "await_service" ? "chat_admin" : state === "await_range" ? "range:2" : incomingText;
    if (/^3$/.test(incomingText) && state === "await_range") selectedId = "range:3";
    if (state === "await_service" && /^chat\s*admin$/i.test(incomingText)) selectedId = "chat_admin";
    if (state === "await_service" && /^order\s*rss$/i.test(incomingText)) selectedId = "order_rss";
    if (state === "await_range") {
      const normalizedRange = incomingText.toLowerCase().replace(/[–—]/g, "-");
      if (normalizedRange.includes("1-1959")) selectedId = "range:1";
      if (normalizedRange.includes("1960-1999")) selectedId = "range:2";
      if (normalizedRange.includes("2001-2011")) selectedId = "range:3";
    }
    if (state === "await_product" && ["44444","44442","44440","22222","22221","11111","11110","40000"].includes(incomingText)) selectedId = `product:${incomingText}`;
    if (state === "await_product" && /^\d{1,2}$/.test(incomingText)) {
      const { data: numberedProducts } = await db.schema("rss").from("products").select("code").eq("is_active", true).in("code", ["44444","44442","44440","22222","22221","11111","11110","40000"]).order("code", { ascending: true });
      const selectedProduct = numberedProducts?.[Number(incomingText) - 1];
      if (selectedProduct) selectedId = `product:${selectedProduct.code}`;
    }
    let context: Context = (current?.context || {}) as Context;
    const upsertConversation = async (nextState: string, nextContext: Context, handoff = false) => {
      await db.from("whatsapp_conversations").upsert({ wa_id: waId, state: nextState, context: nextContext, is_human_handoff: handoff, last_message_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: "wa_id" });
    };

    if (current?.is_human_handoff) continue;
    if (["await_range", "await_product", "await_payment", "await_location"].includes(state)) {
      await upsertConversation("completed", {}, false);
      const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://ajragaming.com").replace(/\/$/, "");
      await sendWhatsAppText(waId, `Pemesanan RSS kini tersedia melalui dua pilihan layanan dengan paket dan harga terbaru. Silakan lanjutkan di sini: ${siteUrl}/order-rss. Jika pembayaran untuk pesanan sebelumnya sudah dilakukan, hubungi admin sebelum membuat pesanan baru.`);
      continue;
    }
    if (selectedId === "chat_admin" || /^admin$/i.test(incomingText)) {
      await upsertConversation("human_handoff", context, true);
      const admin = process.env.AJRA_ADMIN_WHATSAPP;
      await sendWhatsAppText(waId, "Baik, percakapan ini kami teruskan ke admin. Silakan tunggu balasan admin.");
      if (admin) await sendWhatsAppText(admin, `Permintaan bantuan WhatsApp baru dari ${profileName} (+${waId}). Balas pelanggan melalui WhatsApp Business.`);
      continue;
    }
    if (state === "idle" || state === "completed" || ["mulai", "hi", "halo", "hai"].includes(selectedId.toLowerCase())) {
      await upsertConversation("await_service", {});
      await sendWhatsAppButtons(waId, "Halo! Selamat datang di AJRAGAMING. Pilih layanan yang ingin digunakan.", [
        { id: "order_rss", title: "Order RSS" }, { id: "chat_admin", title: "Chat Admin" },
      ]);
      continue;
    }
    if (state === "await_service" && (selectedId === "order_rss" || ["order", "order rss", "harga", "cek harga"].includes(incomingText.toLowerCase()))) {
      await upsertConversation("completed", {}, false);
      const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://ajragaming.com").replace(/\/$/, "");
      await sendWhatsAppText(waId, `Pemesanan RSS kini tersedia melalui dua pilihan layanan dengan paket dan harga terbaru. Silakan lanjutkan di sini: ${siteUrl}/order-rss`);
      continue;
    }
    if (state === "await_range" && selectedId.startsWith("range:")) {
      const range = Number(selectedId.split(":")[1]);
      if (![1, 2, 3].includes(range)) { await sendWhatsAppText(waId, "Pilihan Kingdom tidak valid. Silakan mulai kembali dengan mengetik halo."); continue; }
      const { data: products, error } = await db.schema("rss").from("products")
        .select("code,name,description,price,price_kd_1,price_kd_2,price_kd_3,is_active")
        .eq("is_active", true).order("code", { ascending: true });
      if (error || !products?.length) { await sendWhatsAppText(waId, "Daftar produk sedang tidak tersedia. Pesanan kami arahkan ke admin."); await upsertConversation("human_handoff", {}, true); continue; }
      const rows = products.filter((p) => ["44444","44442","44440","22222","22221","11111","11110","40000"].includes(String(p.code))).map((p) => {
        const productRow = p as unknown as JsonRecord;
        const price = Number(productRow[`price_kd_${range}`] ?? productRow.price ?? 0);
        return { id: `product:${p.code}`, title: `${p.code} — ${money(price)}`, description: String(p.name || p.description || "Paket RSS") };
      });
      context = { range, customerName: profileName };
      await upsertConversation("await_product", context);
      await sendWhatsAppList(waId, "Pilih paket RSS. Harga diambil langsung dari Master Produk.", "Pilih paket", [{ title: "Produk RSS", rows }]);
      continue;
    }
    if (state === "await_product" && selectedId.startsWith("product:")) {
      const code = selectedId.slice("product:".length);
      const { data: product, error } = await db.schema("rss").from("products").select("code,name,price,price_kd_1,price_kd_2,price_kd_3,is_active").eq("code", code).eq("is_active", true).maybeSingle();
      if (error || !product || !["44444","44442","44440","22222","22221","11111","11110","40000"].includes(code)) { await sendWhatsAppText(waId, "Produk tidak tersedia. Ketik halo untuk memulai kembali."); continue; }
      const range = Number(context.range || 0);
      const productRow = product as unknown as JsonRecord;
      const amount = Number(productRow[`price_kd_${range}`] ?? product.price);
      if (!Number.isSafeInteger(amount) || amount <= 0) { await sendWhatsAppText(waId, "Harga produk belum diatur. Silakan Chat Admin."); await upsertConversation("human_handoff", context, true); continue; }
      let selectedSupplier: "jualanrss" | "oldcat";
      try { selectedSupplier = await resolveNewOrderSupplier(db, [code]); }
      catch (error) {
        await sendWhatsAppText(waId, error instanceof Error ? error.message : "Supplier sedang tidak tersedia. Silakan Chat Admin.");
        await upsertConversation("human_handoff", context, true);
        continue;
      }
      const orderNumber = `AJR-WA-${Date.now().toString(36).toUpperCase()}`;
      const { data: customer, error: customerError } = await db.schema("rss").from("customers").insert({ name: profileName, whatsapp: waId }).select("id").single();
      if (customerError) { await sendWhatsAppText(waId, "Data pelanggan gagal disimpan. Silakan Chat Admin."); continue; }
      const { data: tx, error: txError } = await db.schema("rss").from("transactions").insert({ order_number: orderNumber, customer_id: customer.id, subtotal: amount, discount: 0, tax: 0, total: amount, payment_status: "waiting_payment", member_id: null, transaction_type: "order", payment_method: "qris" }).select("id,order_number").single();
      if (txError || !tx) { await sendWhatsAppText(waId, "Transaksi gagal dibuat. Silakan Chat Admin."); continue; }
      let q: Awaited<ReturnType<typeof createKipayTransaction>>;
      try {
        q = await createKipayTransaction(amount, `AJRAGAMING ${orderNumber}`);
      } catch (providerError) {
        await db.schema("rss").from("transactions").update({ payment_status: "failed" }).eq("id", tx.id);
        console.error("KiPay WhatsApp checkout create failed", providerError);
        await sendWhatsAppText(waId, "QRIS gagal dibuat. Pesanan dialihkan ke admin.");
        await upsertConversation("human_handoff", context, true);
        continue;
      }
      const qrPath = kipayQrPath(q.trx_id);
      await db.schema("rss").from("transactions").update({
        payment_reference: q.trx_id,
        payment_url: qrPath,
        payment_expires_at: q.expires_at || null,
        payment_provider_total: Number(q.amount),
      }).eq("id", tx.id);
      context = { ...context, productCode: code, productName: String(product.name || code), amount, transactionId: tx.id, orderNumber, customerName: profileName, supplier: selectedSupplier };
      await upsertConversation("await_payment", context);
      const qrPublicUrl = `${(process.env.NEXT_PUBLIC_SITE_URL || "https://ajragaming.com").replace(/\/$/, "")}${qrPath}`;
      await sendWhatsAppText(waId, `Detail pesanan AJRAGAMING\nOrder: ${orderNumber}\nPaket: ${code}\nTotal: ${money(Number(q.amount))}\n\nSilakan buka gambar QRIS berikut untuk membayar: ${qrPublicUrl}\n\nSetelah pembayaran terverifikasi, bot akan meminta lokasi Castle. Jangan kirim lokasi sebelum pembayaran berhasil.`);
      continue;
    }
    if (state === "await_location") {
      const match = incomingText.match(/^\[([^\]]{1,20})\]\s*(.{1,1}[^\n]{0,79}?)\s+K:(\d{1,4})\s+X:(\d{1,3})\s+Y:(\d{1,3})$/i);
      if (!match) { await sendWhatsAppText(waId, "Format lokasi belum sesuai. Kirim hanya satu baris dengan format:\n[Guild]Nama K:1827 X:162 Y:176\nJangan tambahkan pesan lain."); continue; }
      const guild = match[1].trim(); const player = match[2].trim(); const kingdom = Number(match[3]); const x = Number(match[4]); const y = Number(match[5]);
      const range = Number(context.range || 0);
      const validRange = range === 1 ? kingdom >= 1 && kingdom <= 1959 : range === 2 ? kingdom >= 1960 && kingdom <= 1999 : range === 3 ? kingdom >= 2001 && kingdom <= 2011 : false;
      if (!validRange || kingdom === 2000 || x > 999 || y > 999) { await sendWhatsAppText(waId, "Kingdom atau koordinat tidak sesuai pilihan range. Kirim ulang lokasi dengan format yang benar."); continue; }
      const selectedSupplier = context.supplier || await resolveNewOrderSupplier(db, [String(context.productCode || "")]);
      const { data: order, error: orderError } = await db.schema("rss").from("orders").insert({ transaction_id: context.transactionId, product_code: context.productCode, player_name: player, guild: `[${guild}]`, kingdom, x, y, supplier: selectedSupplier, terms_agreed: true, terms_agreed_at: new Date().toISOString(), delivery_status: "queued" }).select("id").single();
      if (orderError || !order) { await sendWhatsAppText(waId, "Lokasi diterima tetapi order gagal disimpan. Admin akan memeriksa pembayaran dan pesanan."); await upsertConversation("human_handoff", context, true); continue; }
      if (selectedSupplier === "oldcat") {
        await sendWhatsAppText(waId, "Pesanan diterima dan masuk antrean OldCat. Admin akan menghubungi kamu jika worker membutuhkan pemeriksaan manual.");
        await upsertConversation("completed", context);
        continue;
      }
      try {
        const submitted = await submitPaidOrderToJualanRss(db, order.id);
        if (submitted.manualReview) { await sendWhatsAppText(waId, "Pesanan diterima dan sedang diperiksa admin. Jangan kirim ulang lokasi."); await upsertConversation("human_handoff", { ...context }, true); continue; }
        await sendWhatsAppText(waId, "Pesanan sedang diproses. Terima kasih! Jika ada kendala, admin akan menghubungi melalui WhatsApp.");
        await upsertConversation("completed", { ...context, supplierOrderId: submitted.supplierOrderId || "" });
      } catch (error) {
        console.error("WhatsApp RSS supplier submission failed", error);
        await db.schema("rss").from("orders").update({ delivery_status: "manual_review" }).eq("id", order.id);
        await sendWhatsAppText(waId, "Pesanan masuk pemeriksaan manual admin. Mohon jangan membuat pesanan ulang.");
        await upsertConversation("human_handoff", context, true);
      }
      continue;
    }
    if (state === "await_payment") {
      await sendWhatsAppText(waId, "Pembayaran masih menunggu verifikasi. Setelah berhasil, instruksi pengiriman lokasi Castle akan dikirim otomatis.");
      continue;
    }
    await sendWhatsAppText(waId, "Ketik halo untuk memulai order RSS atau pilih Chat Admin untuk bantuan.");
  }
  return NextResponse.json({ received: true });
}
