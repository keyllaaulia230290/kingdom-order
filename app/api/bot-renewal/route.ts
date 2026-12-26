import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { normalizeMemberPhone } from "@/lib/member-otp";
import { quoteBotRenewal } from "@/lib/bot-renewal";
import { createKipayTransaction, kipayQrPath } from "@/lib/kipay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const checkoutSchema = z.object({
  packageId: z.string().uuid(),
  botIds: z.array(z.string().uuid()).min(1).max(20),
  promoCode: z.string().trim().max(40).optional().default(""),
  buyerName: z.string().trim().min(2).max(100),
  buyerPhone: z.string().trim().min(8).max(24),
});

export async function GET(request: Request) {
  const db = getSupabaseAdmin();
  const url = new URL(request.url);
  const transactionId = url.searchParams.get("id");
  if (transactionId) {
    if (!z.string().uuid().safeParse(transactionId).success) return NextResponse.json({ error: "ID transaksi tidak valid." }, { status: 400 });
    const { data: purchase, error } = await db.from("bot_renewal_transactions")
      .select("id,package_name,duration_days,total,bot_count,payment_status,renewal_status,paid_at,created_at")
      .eq("id", transactionId).maybeSingle();
    if (error) return NextResponse.json({ error: "Gagal membaca status pembayaran." }, { status: 500 });
    if (!purchase) return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    const { data: bots, error: botError } = await db.from("bot_renewal_transaction_bots")
      .select("bot_name,igg_id,expiry_after,renewal_status,failure_message")
      .eq("transaction_id", transactionId).order("created_at");
    if (botError) return NextResponse.json({ error: "Gagal membaca hasil perpanjangan." }, { status: 500 });
    return NextResponse.json({ ...purchase, bots: bots || [] }, { headers: { "Cache-Control": "no-store" } });
  }

  const { data, error } = await db.from("bot_renewal_packages")
    .select("id,code,name,duration_days,price,is_active,sort_order")
    .eq("is_active", true).gt("price", 0).order("sort_order");
  if (error) return NextResponse.json({ error: "Paket perpanjangan belum dapat dimuat." }, { status: 500 });
  return NextResponse.json({ packages: data || [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  try {
    const parsed = checkoutSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Data checkout belum lengkap atau tidak valid." }, { status: 400 });
    const input = parsed.data;
    const buyerPhone = normalizeMemberPhone(input.buyerPhone);
    const botIds = [...new Set(input.botIds)];
    const quote = await quoteBotRenewal(input.packageId, botIds, input.promoCode);
    const db = getSupabaseAdmin();
    const { data: bots, error: botsError } = await db.from("bot_accounts")
      .select("id,customer_id,nickname,bot_code,expired_at").in("id", botIds);
    if (botsError) throw botsError;
    if (!bots || bots.length !== botIds.length) throw new Error("Data bot berubah. Lakukan pencarian kembali sebelum membayar.");
    const customerIds = [...new Set(bots.map((bot) => String(bot.customer_id)).filter(Boolean))];
    const phones = new Map<string, string>();
    if (customerIds.length) {
      const { data: customers, error: customersError } = await db.from("bot_customers").select("id,phone").in("id", customerIds);
      if (customersError) throw customersError;
      for (const customer of customers || []) phones.set(String(customer.id), String(customer.phone || ""));
    }

    const { data: purchase, error: purchaseError } = await db.from("bot_renewal_transactions").insert({
      buyer_name: input.buyerName,
      buyer_phone: buyerPhone,
      package_id: quote.package.id,
      package_code: quote.package.code,
      package_name: quote.package.name,
      duration_days: quote.package.duration_days,
      unit_price: quote.package.price,
      bot_count: bots.length,
      subtotal: quote.subtotal,
      discount: quote.discount,
      promo_code: quote.promoCode,
      total: quote.total,
    }).select("id").single();
    if (purchaseError) throw purchaseError;

    const botRows = bots.map((bot) => ({
      transaction_id: purchase.id,
      bot_account_id: bot.id,
      bot_name: String(bot.nickname || "Bot"),
      igg_id: String(bot.bot_code || ""),
      linked_phone: phones.get(String(bot.customer_id)) || null,
      expiry_before: bot.expired_at,
    }));
    const { error: childError } = await db.from("bot_renewal_transaction_bots").insert(botRows);
    if (childError) {
      await db.from("bot_renewal_transactions").update({ payment_status: "failed", renewal_status: "partial_failed" }).eq("id", purchase.id);
      throw childError;
    }

    let payment;
    try {
      payment = await createKipayTransaction(quote.total, `Perpanjangan bot ${purchase.id.slice(0, 8)}`);
    } catch (error) {
      await db.from("bot_renewal_transactions").update({ payment_status: "failed" }).eq("id", purchase.id);
      throw error;
    }
    const paymentUrl = kipayQrPath(payment.trx_id);
    const { error: paymentUpdateError } = await db.from("bot_renewal_transactions").update({
      payment_reference: payment.trx_id,
      payment_provider_total: Number(payment.amount),
      payment_url: paymentUrl,
    }).eq("id", purchase.id);
    if (paymentUpdateError) throw paymentUpdateError;
    return NextResponse.json({
      success: true,
      transactionId: purchase.id,
      packageName: quote.package.name,
      botCount: quote.botCount,
      subtotal: quote.subtotal,
      discount: quote.discount,
      total: quote.total,
      paymentTotal: Number(payment.amount),
      paymentReference: payment.trx_id,
      paymentUrl,
      expiresAt: payment.expires_at || null,
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal membuat pembayaran perpanjangan." }, { status: 400 });
  }
}
