import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { sendWhatsAppText } from "@/lib/whatsapp-cloud";
import { queueWhatsAppNotification } from "@/lib/whatsapp";
import { submitPaidTransactionToJualanRss } from "@/lib/jualanrss";
import { getKipayTransaction, mapKipayStatus, verifyKipayWebhook } from "@/lib/kipay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const rawBody = Buffer.from(await request.arrayBuffer());
    if (!verifyKipayWebhook(rawBody, request.headers)) {
      return NextResponse.json({ error: "Signature KiPay tidak valid atau sudah kedaluwarsa." }, { status: 401 });
    }
    let payload: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(rawBody.toString("utf8"));
      if (!parsed || typeof parsed !== "object") throw new Error("Invalid event");
      payload = parsed as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Payload webhook tidak valid." }, { status: 400 });
    }
    const eventName = String(payload.event || "");
    if (eventName === "webhook.test") return NextResponse.json({ received: true, test: true });
    const providerTransaction = payload.transaction && typeof payload.transaction === "object" ? payload.transaction as Record<string, unknown> : {};
    const providerId = String(providerTransaction.trx_id || "");
    if (!providerId || !["transaction.paid", "transaction.expired", "transaction.cancelled"].includes(eventName)) {
      return NextResponse.json({ received: true, ignored: true });
    }
    if (String(providerTransaction.mode || "") === "sandbox") return NextResponse.json({ received: true, sandbox: true });

    // A valid webhook is only a notification. Confirm the current transaction state
    // directly with KiPay before changing balances or fulfilling an order.
    const verified = await getKipayTransaction(providerId);
    const verifiedStatus = mapKipayStatus(verified.status);
    const event = {
      event: verifiedStatus === "paid" ? "payment.success" : verifiedStatus === "expired" ? "payment.expired" : verifiedStatus === "cancelled" ? "payment.failed" : "payment.pending",
      transaction_id: providerId,
      total_amount: Number(verified.amount),
      paid_at: verified.matched_at || new Date().toISOString(),
    } as Record<string, unknown>;
    const normalizedEvent = String(event.event);
    if (!["payment.success", "payment.expired", "payment.failed"].includes(normalizedEvent)) {
      return NextResponse.json({ received: true, pending: true });
    }
  const db = getSupabaseAdmin();

  const { data: publicRenewal, error: publicRenewalLookupError } = await db.from("bot_renewal_transactions")
    .select("id,payment_status,payment_provider_total")
    .eq("payment_reference", providerId).maybeSingle();
  if (publicRenewalLookupError) return NextResponse.json({ error: "Gagal memeriksa transaksi perpanjangan bot." }, { status: 500 });
  if (publicRenewal) {
    if (normalizedEvent === "payment.success") {
      if (Number(event.total_amount) !== Number(publicRenewal.payment_provider_total)) {
        return NextResponse.json({ error: "Nominal perpanjangan bot tidak cocok." }, { status: 409 });
      }
      const { data: result, error } = await db.rpc("confirm_bot_renewal_transaction_paid", {
        p_transaction_id: publicRenewal.id,
        p_paid_at: typeof event.paid_at === "string" ? event.paid_at : new Date().toISOString(),
      });
      if (error || !result?.success) {
        console.error("Bot renewal fulfillment needs retry", error || result);
        return NextResponse.json({ error: "Pembayaran tercatat, tetapi perpanjangan belum selesai. Webhook dapat dicoba ulang." }, { status: 500 });
      }
    } else {
      const nextStatus = normalizedEvent === "payment.expired" ? "expired" : "failed";
      const { error } = await db.from("bot_renewal_transactions").update({ payment_status: nextStatus })
        .eq("id", publicRenewal.id).eq("payment_status", "waiting_payment");
      if (error) return NextResponse.json({ error: "Gagal memperbarui status perpanjangan." }, { status: 500 });
    }
    return NextResponse.json({ received: true, type: "public_bot_renewal" });
  }

  const { data: renewal, error: renewalLookupError } = await db.from("bot_subscription_renewals")
    .select("id,payment_status,payment_provider_total")
    .eq("payment_reference", providerId).maybeSingle();
  if (renewalLookupError) return NextResponse.json({ error: "Gagal memeriksa transaksi perpanjangan bot." }, { status: 500 });
  if (renewal) {
    if (normalizedEvent === "payment.success") {
      if (Number(event.total_amount) !== Number(renewal.payment_provider_total)) return NextResponse.json({ error: "Nominal perpanjangan bot tidak cocok." }, { status: 409 });
      const { data: result, error } = await db.rpc("confirm_bot_subscription_renewal_paid", { p_renewal_id: renewal.id, p_paid_at: typeof event.paid_at === "string" ? event.paid_at : new Date().toISOString() });
      if (error || !result?.success) return NextResponse.json({ error: "Perpanjangan belum dapat dikonfirmasi. Webhook dapat dicoba ulang." }, { status: 500 });
    } else {
      const nextStatus = normalizedEvent === "payment.expired" ? "expired" : "failed";
      const { error } = await db.from("bot_subscription_renewals").update({ payment_status: nextStatus }).eq("id", renewal.id).eq("payment_status", "waiting_payment");
      if (error) return NextResponse.json({ error: "Gagal memperbarui status perpanjangan." }, { status: 500 });
    }
    return NextResponse.json({ received: true, type: "bot_subscription_renewal" });
  }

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

    if (normalizedEvent === "payment.success") {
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
      const nextStatus = normalizedEvent === "payment.expired" ? "expired" : "failed";
      const { error: depositStatusError } = await db.schema("rss").from("wallet_deposits")
        .update({ status: nextStatus })
        .eq("id", deposit.id)
        .eq("status", "waiting_payment");
      if (depositStatusError) return NextResponse.json({ error: "Gagal memperbarui status deposit." }, { status: 500 });
    }

    return NextResponse.json({ received: true, type: "jrapay_deposit" });
  }

  // Product/manual checkout orders are confirmed here as well, so they do not
  // depend on a customer pressing the manual "check payment" button.
  const { data: manualOrder, error: manualLookupError } = await db
    .from("manual_orders")
    .select("id,transaction_id,payment_status,payment_provider_total,amount,promo_id,customer_name,whatsapp,product_name")
    .eq("transaction_id", providerId)
    .maybeSingle();
  if (manualLookupError) return NextResponse.json({ error: "Gagal memeriksa pesanan manual." }, { status: 500 });
  if (manualOrder) {
    if (normalizedEvent === "payment.success" && Number(event.total_amount) !== Number(manualOrder.payment_provider_total)) {
      return NextResponse.json({ error: "Nominal pembayaran manual tidak cocok." }, { status: 409 });
    }
    if (normalizedEvent === "payment.success") {
      const { data: changed, error: updateError } = await db.from("manual_orders")
        .update({ payment_status: "paid", paid_at: typeof event.paid_at === "string" ? event.paid_at : new Date().toISOString() })
        .eq("id", manualOrder.id).eq("payment_status", "pending").select("id");
      if (updateError) return NextResponse.json({ error: "Gagal mengonfirmasi pesanan manual." }, { status: 500 });
      if (changed?.length) {
        if (manualOrder.promo_id) {
          const { data: promoRow } = await db.schema("rss").from("promo_codes").select("usage_count").eq("id", manualOrder.promo_id).maybeSingle();
          if (promoRow) await db.schema("rss").from("promo_codes").update({ usage_count: Number(promoRow.usage_count || 0) + 1 }).eq("id", manualOrder.promo_id);
        }
        const adminPhone = process.env.AJRA_ADMIN_WHATSAPP || "6285885385659";
        const message = `Pembayaran berhasil! Pesanan ${manualOrder.product_name} Anda sudah masuk antrean AJRAGAMING.`;
        await Promise.allSettled([
          queueWhatsAppNotification({ orderId: manualOrder.id, eventKey: "payment-paid-customer", recipient: String(manualOrder.whatsapp), message }),
          queueWhatsAppNotification({ orderId: manualOrder.id, eventKey: "payment-paid-admin", recipient: adminPhone, message: `PESANAN BARU AJRAGAMING\nID: ${manualOrder.id}\nPelanggan: ${manualOrder.customer_name}\nWhatsApp: ${manualOrder.whatsapp}\nProduk: ${manualOrder.product_name}\nTotal: Rp${Number(manualOrder.amount).toLocaleString("id-ID")}\nPembayaran: LUNAS\nStatus: PENDING` }),
        ]);
      }
    } else {
      const nextStatus = normalizedEvent === "payment.expired" ? "expired" : "failed";
      const { error: updateError } = await db.from("manual_orders").update({ payment_status: nextStatus }).eq("id", manualOrder.id).eq("payment_status", "pending");
      if (updateError) return NextResponse.json({ error: "Gagal memperbarui status pesanan manual." }, { status: 500 });
    }
    return NextResponse.json({ received: true, type: "manual_order" });
  }

  const { data: tx, error } = await db.schema("rss").from("transactions")
    .select("id,order_number,customer_id,payment_status,payment_provider_total,total,customers(name,whatsapp)")
    .eq("payment_reference", providerId).maybeSingle();
  if (error || !tx) return NextResponse.json({ error: "Transaksi tidak ditemukan" }, { status: 404 });

  if (normalizedEvent === "payment.success" && Number(event.total_amount) !== Number(tx.payment_provider_total)) {
    return NextResponse.json({ error: "Nominal pembayaran tidak cocok" }, { status: 409 });
  }

  let paymentConfirmed = false;
  if (normalizedEvent === "payment.success") {
    const { data: result, error: rpcError } = await db.schema("rss").rpc("confirm_transaction_paid", {
      p_transaction_id: tx.id,
      p_paid_at: (typeof event.paid_at === "string" ? event.paid_at : new Date().toISOString()),
      p_source: "kipay_webhook",
      p_admin_email: null,
    });
    if (rpcError || !result?.success) {
      console.error("Atomic payment confirmation failed", rpcError || result);
      return NextResponse.json({ error: "Pembayaran belum dapat dikonfirmasi secara atomik. Webhook boleh dicoba ulang." }, { status: 500 });
    }
    paymentConfirmed = true;
    // The customer payment is confirmed first. Only then submit the paid order
    // to JualanRSS, guarded by the one-time supplier submission ledger.
    const supplierResults = await submitPaidTransactionToJualanRss(db, tx.id);
    console.log("JualanRSS paid transaction submission", { transactionId: tx.id, supplierResults });
  } else {
    const nextStatus = normalizedEvent === "payment.expired" ? "expired" : "failed";
    const { error: updateError } = await db.schema("rss").from("transactions")
      .update({ payment_status: nextStatus })
      .eq("id", tx.id)
      .eq("payment_status", "waiting_payment");
    if (updateError) return NextResponse.json({ error: "Gagal memperbarui status pembayaran" }, { status: 500 });
  }

  // Log only after the business transition succeeds. If the RPC fails, provider
  // retries remain processable. Duplicate delivery is safe because the RPC is idempotent.
  const eventId = `${providerId}:${normalizedEvent}`;
  const { error: logError } = await db.schema("rss").from("payment_logs").insert({
    transaction_id: tx.id, provider: "kipay", event_id: eventId, payload: event,
  });
  if (logError && logError.code !== "23505") {
    console.error("Payment event log insert failed", logError.message);
    return NextResponse.json({ error: "Status pembayaran diperbarui, tetapi log event gagal disimpan." }, { status: 500 });
  }

  if (paymentConfirmed) {
    // WhatsApp RSS checkout does not create its order row until the paid customer
    // sends the Castle location. Move the conversation forward only after the
    // payment RPC has atomically confirmed the transaction.
    const { data: waConversation, error: waConversationError } = await db
      .from("whatsapp_conversations")
      .select("wa_id,context,state,is_human_handoff")
      .contains("context", { transactionId: tx.id })
      .maybeSingle();
    if (waConversationError) {
      console.error("WhatsApp paid conversation lookup failed", waConversationError.message);
    } else if (waConversation && !waConversation.is_human_handoff && waConversation.state === "await_payment") {
      const { error: waStateError } = await db.from("whatsapp_conversations")
        .update({ state: "await_location", updated_at: new Date().toISOString(), last_message_at: new Date().toISOString() })
        .eq("wa_id", waConversation.wa_id).eq("state", "await_payment");
      if (waStateError) console.error("WhatsApp conversation state update failed", waStateError.message);
      try {
        await sendWhatsAppText(String(waConversation.wa_id),
          "Pembayaran sudah berhasil diterima. Sekarang kirim HANYA lokasi Castle dalam satu baris dengan format:\n[Guild]Nama K:1827 X:162 Y:176\n\nKetentuan: buka guild untuk proses RSS, jangan ganti nama, pastikan lokasi bersih, jangan jadikan bot RSS sebagai R5. Jika RSS kurang, jangan keluar guild atau pindah lokasi; kirim screenshot ke admin. Jika keluar guild, ganti nama, guild penuh, atau guild bubar, pesanan dianggap selesai dan tidak ada refund.");
      } catch (sendError) {
        console.error("WhatsApp location prompt delivery failed", sendError);
      }
    }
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
            message: `✅ *AJRAGAMING — PEMBAYARAN BERHASIL*\n\nHalo ${customer?.name || "Kak"}! Pembayaran kamu sudah kami terima. 🎉\n\n━━━━━━━━━━━━━━━━━━\n🧾 Order: *${tx.order_number}*\n🎮 Player: ${order.player_name}\n📦 Paket: ${order.product_code}\n💰 Total: *Rp ${Number(tx.total || 0).toLocaleString("id-ID")}*\n💳 Metode: *QRIS*\n📌 Status: *LUNAS*\n━━━━━━━━━━━━━━━━━━\n\n⚡ Pesanan sudah masuk antrean pengiriman. Mohon tunggu proses selanjutnya.\n\n💙 Terima kasih telah mempercayai AJRAGAMING!`,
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
    console.error("KiPay webhook unhandled error", error instanceof Error ? {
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
