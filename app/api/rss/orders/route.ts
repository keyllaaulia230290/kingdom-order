import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { createKipayTransaction, kipayQrPath } from "@/lib/kipay";
import { getMemberContext, parseGameTarget, publicRssError, quoteRssOrder, supplierFor } from "@/lib/rss-ordering";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({
  serviceCode: z.enum(["fast", "slow"]), productCode: z.string().trim().min(1).max(80),
  target: z.string().trim().min(12).max(240), promo: z.string().trim().max(40).optional().default(""), termsAccepted: z.literal(true),
  buyer: z.object({ name: z.string().trim().min(2).max(80).optional(), whatsapp: z.string().trim().min(8).max(20).optional() }).optional(),
});

function phone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.startsWith("0") ? `62${digits.slice(1)}` : digits.startsWith("8") ? `62${digits}` : digits;
}

export async function POST(request: Request) {
  const db = getSupabaseAdmin();
  let transactionId: string | null = null;
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Data checkout tidak valid." }, { status: 400 });
    const target = parseGameTarget(parsed.data.target);
    if (!target) return NextResponse.json({ error: "Format Game Information tidak valid. Periksa Castle, Kingdom 1–1900, X, dan Y." }, { status: 400 });
    if (parsed.data.serviceCode === "fast" && target.player.length > 12) return NextResponse.json({ error: "Nama castle RSS FAST maksimal 12 karakter sesuai format game." }, { status: 400 });
    const { memberId } = await getMemberContext();
    let profile: { display_name?: string | null; whatsapp?: string | null } | null = null;
    if (memberId) {
      const { data, error } = await db.schema("rss").from("member_profiles").select("display_name,whatsapp").eq("user_id", memberId).maybeSingle();
      if (error) throw error;
      profile = data;
    }
    const buyer = { name: String(profile?.display_name || parsed.data.buyer?.name || "").trim(), whatsapp: phone(String(profile?.whatsapp || parsed.data.buyer?.whatsapp || "")) };
    if (buyer.name.length < 2 || !/^62\d{8,13}$/.test(buyer.whatsapp)) return NextResponse.json({ error: "Isi nama dan nomor WhatsApp aktif untuk menerima informasi pesanan." }, { status: 400 });
    const quote = await quoteRssOrder(db, { serviceCode: parsed.data.serviceCode, productCode: parsed.data.productCode,
      kingdom: target.kingdom, promo: parsed.data.promo, memberId, memberBalance: memberId ? Number((await db.schema("rss").from("member_wallets").select("balance").eq("user_id", memberId).maybeSingle()).data?.balance || 0) : 0 });
    const supplier = supplierFor(parsed.data.serviceCode);
    const orderNumber = `AJR-${Date.now().toString(36).toUpperCase()}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const { data: customer, error: customerError } = await db.schema("rss").from("customers").insert({ name: buyer.name, whatsapp: buyer.whatsapp }).select("id").single();
    if (customerError) throw customerError;
    const { data: transaction, error: transactionError } = await db.schema("rss").from("transactions").insert({
      order_number: orderNumber, customer_id: customer.id, subtotal: quote.subtotal, discount: quote.discount, tax: quote.tax, total: quote.total,
      payment_status: "waiting_payment", promo_code: quote.promoCode, member_id: memberId, transaction_type: "order", payment_method: "qris",
      service_code: parsed.data.serviceCode, supplier,
    }).select("id,order_number").single();
    if (transactionError) throw transactionError;
    transactionId = transaction.id;
    const { error: orderError } = await db.schema("rss").from("orders").insert({
      transaction_id: transaction.id, service_code: parsed.data.serviceCode, supplier, product_code: parsed.data.productCode,
      service_product_name: quote.productName, unit_price: quote.price, target_text: target.raw, player_name: target.player, guild: target.guild,
      kingdom: target.kingdom, x: target.x, y: target.y, terms_agreed: true, terms_agreed_at: new Date().toISOString(), delivery_status: "waiting_payment",
    });
    if (orderError) throw orderError;

    let payment: Awaited<ReturnType<typeof createKipayTransaction>>;
    try {
      payment = await createKipayTransaction(quote.total, `AJRAGAMING ${transaction.order_number}`);
    } catch (error) {
      await db.schema("rss").from("transactions").update({ payment_status: "failed" }).eq("id", transaction.id);
      await db.schema("rss").from("orders").update({ delivery_status: "cancelled", supplier_status: "CANCELLED" }).eq("transaction_id", transaction.id);
      throw error;
    }
    const qrPath = kipayQrPath(payment.trx_id);
    const { error: paymentUpdateError } = await db.schema("rss").from("transactions").update({ payment_reference: payment.trx_id,
      payment_url: qrPath, payment_expires_at: payment.expires_at || null, payment_provider_total: Number(payment.amount) }).eq("id", transaction.id);
    if (paymentUpdateError) throw paymentUpdateError;
    if (quote.promoCode) {
      const { data: promo } = await db.schema("rss").from("promo_codes").select("usage_count").eq("code", quote.promoCode).maybeSingle();
      if (promo) await db.schema("rss").from("promo_codes").update({ usage_count: Number(promo.usage_count || 0) + 1 }).eq("code", quote.promoCode);
    }
    return NextResponse.json({ success: true, transactionId: transaction.id, orderNumber: transaction.order_number,
      subtotal: quote.subtotal, discount: quote.discount, memberDiscount: quote.memberDiscount, promoDiscount: quote.promoDiscount,
      tax: quote.tax, total: quote.total, promoCode: quote.promoCode, paymentStatus: "waiting_payment", paymentReady: true,
      payment: { providerTransactionId: payment.trx_id, amount: Number(payment.amount), totalAmount: Number(payment.amount),
        adminFee: Number(payment.fee_amount || 0), qrImage: qrPath, paymentUrl: qrPath, expiresAt: payment.expires_at || null },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("RSS checkout failed", { transactionId, error });
    return NextResponse.json({ error: publicRssError(error) }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
}
