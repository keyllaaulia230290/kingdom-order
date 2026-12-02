import { NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { submitPaidTransactionToJualanRss } from "@/lib/jualanrss";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
  const rawBody = Buffer.from(await request.arrayBuffer());
  const signature = request.headers.get("x-buatqris-signature") || "";
  const secret = process.env.BUATQRIS_SIGNING_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook belum dikonfigurasi" }, { status: 503 });

  const expected = "sha256=" + createHmac("sha256", secret).update(rawBody).digest("hex");
  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(signature);
  if (expectedBuffer.length !== receivedBuffer.length || !timingSafeEqual(expectedBuffer, receivedBuffer)) {
    return NextResponse.json({ error: "Signature tidak valid" }, { status: 401 });
  }

  let event: Record<string, unknown>;
  try { const parsed: unknown = JSON.parse(rawBody.toString("utf8")); if (!parsed || typeof parsed !== "object") throw new Error("Invalid event"); event = parsed as Record<string, unknown>; }
  catch { return NextResponse.json({ error: "JSON tidak valid" }, { status: 400 }); }

  const eventName = String(event.event || "");
  const providerId = String(event.transaction_id || "");
  if (!providerId || !["payment.success", "payment.expired", "payment.failed"].includes(eventName)) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const db = getSupabaseAdmin();

  // JraPay deposits use the same QRIS webhook, but are credited through a
  // separate idempotent RPC so a retry can never award cashback twice.
  const { data: deposit, error: depositLookupError } = await db
    .schema("rss").from("wallet_deposits")
    .select("id,amount,status,payment_provider_total")
    .eq("payment_reference", providerId)
    .maybeSingle();

  if (depositLookupError) {
    console.error("JraPay deposit lookup failed", depositLookupError.message);
    return NextResponse.json({ error: "Gagal memeriksa deposit JraPay." }, { status: 500 });
  }

  if (deposit) {
    if (event.is_test === true) return NextResponse.json({ received: true, sandbox: true });

    if (eventName === "payment.success") {
      if (Number(event.total_amount) !== Number(deposit.payment_provider_total)) {
        return NextResponse.json({ error: "Nominal deposit tidak cocok" }, { status: 409 });
      }
      const { data: credited, error: creditError } = await db.schema("rss").rpc("confirm_wallet_deposit", {
        p_deposit_id: deposit.id,
        p_paid_at: (typeof event.paid_at === "string" ? event.paid_at : new Date().toISOString()),
      });
      if (creditError || !credited?.success) {
        console.error("JraPay deposit confirmation failed", creditError || credited);
        return NextResponse.json({ error: "Deposit belum dapat dikonfirmasi. Webhook dapat dicoba ulang." }, { status: 500 });
      }
    } else {
      const nextStatus = eventName === "payment.expired" ? "expired" : "failed";
      const { error: depositStatusError } = await db.schema("rss").from("wallet_deposits")
        .update({ status: nextStatus })
        .eq("id", deposit.id)
        .eq("status", "waiting_payment");
      if (depositStatusError) return NextResponse.json({ error: "Gagal memperbarui status deposit." }, { status: 500 });
    }

    return NextResponse.json({ received: true, type: "jrapay_deposit" });
  }

  const { data: tx, error } = await db.schema("rss").from("transactions")
    .select("id,order_number,customer_id,payment_status,payment_provider_total,total,customers(name,whatsapp)")
    .eq("payment_reference", providerId).maybeSingle();
  if (error || !tx) return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });
  if (event.is_test === true) return NextResponse.json({ received: true, sandbox: true });

  if (eventName === "payment.success" && Number(event.total_amount) !== Number(tx.payment_provider_total)) {
    return NextResponse.json({ error: "Nominal pembayaran tidak cocok" }, { status: 409 });
  }

  let paymentConfirmed = false;
  if (eventName === "payment.success") {
    const { data: result, error: rpcError } = await db.schema("rss").rpc("confirm_transaction_paid", {
      p_transaction_id: tx.id,
      p_paid_at: (typeof event.paid_at === "string" ? event.paid_at : new Date().toISOString()),
      p_source: "buatqris_webhook",
      p_admin_email: null,
    });
    if (rpcError || !result?.success) {
      console.error("Atomic payment confirmation failed", rpcError || result);
      return NextResponse.json({ error: "Pembayaran belum dapat dikonfirmasi secara atomik. Webhook boleh dicoba ulang." }, { status: 500 });
    }
    paymentConfirmed = true;
    // Supplier Coin is charged only after the customer QRIS payment is confirmed.
    // Supplier failures are recorded for admin review; they must not undo a paid transaction.
    try {
      await submitPaidTransactionToJualanRss(db, tx.id);
    } catch (supplierError) {
      console.error("JualanRSS submission needs admin review", supplierError);
    }
  } else {
    const nextStatus = eventName === "payment.expired" ? "expired" : "failed";
    const { error: updateError } = await db.schema("rss").from("transactions")
      .update({ payment_status: nextStatus })
      .eq("id", tx.id)
      .eq("payment_status", "waiting_payment");
    if (updateError) return NextResponse.json({ error: "Gagal memperbarui status pembayaran" }, { status: 500 });
  }

  // Log only after the business transition succeeds. If the RPC fails, provider
  // retries remain processable. Duplicate delivery is safe because the RPC is idempotent.
  const eventId = `${providerId}:${eventName}`;
  const { error: logError } = await db.schema("rss").from("payment_logs").insert({
    transaction_id: tx.id, provider: "buatqris", event_id: eventId, payload: event,
  });
  if (logError && logError.code !== "23505") {
    console.error("Payment event log insert failed", logError.message);
    return NextResponse.json({ error: "Status pembayaran diperbarui, tetapi log event gagal disimpan." }, { status: 500 });
  }

  if (paymentConfirmed) {
    const customer = Array.isArray(tx.customers) ? tx.customers[0] : tx.customers;
    const whatsapp = String(customer?.whatsapp || "").trim();
    if (whatsapp) {
      const { data: paidOrders, error: paidOrdersError } = await db.schema("rss").from("orders")
        .select("id,player_name,product_code")
        .eq("transaction_id", tx.id);
      if (!paidOrdersError && paidOrders?.length) {
        const { error: eventQueueError } = await db.schema("rss").from("whatsapp_event_outbox").upsert(
          paidOrders.map((order) => ({
            order_id: order.id,
            event_type: "payment_confirmed",
            recipient: whatsapp,
            message: `✅ *AJRASTORE — PEMBAYARAN BERHASIL*\n\nHalo ${customer?.name || "Kak"}! Pembayaran kamu sudah kami terima. 🎉\n\n━━━━━━━━━━━━━━━━━━\n🧾 Order: *${tx.order_number}*\n🎮 Player: ${order.player_name}\n📦 Paket: ${order.product_code}\n💰 Total: *Rp ${Number(tx.total || 0).toLocaleString("id-ID")}*\n💳 Metode: *QRIS*\n📌 Status: *LUNAS*\n━━━━━━━━━━━━━━━━━━\n\n⚡ Pesanan sudah masuk antrean pengiriman. Mohon tunggu proses selanjutnya.\n\n💙 Terima kasih telah mempercayai AJRASTORE!`,
            state: "PENDING",
          })),
          { onConflict: "order_id,event_type", ignoreDuplicates: true },
        );
        if (eventQueueError) console.error("Payment event notification queue failed", eventQueueError.message);
      }

    }
  }

  return NextResponse.json({ received: true });
  } catch (error) {
    // Keep provider callbacks from becoming opaque Cloudflare 502 responses.
    // Detailed diagnostics stay in Worker logs; never return secrets or raw payloads.
    console.error("BuatQRIS webhook unhandled error", error instanceof Error ? {
      name: error.name,
      message: error.message,
      stack: error.stack,
    } : error);
    return NextResponse.json(
      { error: "Webhook gagal diproses. Silakan provider mencoba ulang.", retryable: true },
      { status: 500 },
    );
  }
}
