import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getSupabaseServer } from "@/lib/supabase-server";
import { normalizeMemberPhone } from "@/lib/member-otp";
import { createKipayTransaction, kipayQrPath } from "@/lib/kipay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const input = z.object({
  botId: z.string().uuid(),
  packageId: z.string().uuid().optional(),
  packageName: z.string().trim().min(1).max(80).optional(),
  promo: z.string().trim().max(40).optional().default(""),
}).refine((value) => Boolean(value.packageId || value.packageName), { message: "Paket wajib dipilih." });

async function currentUser() {
  const auth = await getSupabaseServer();
  const { data: { user } } = await auth.auth.getUser();
  return user;
}

export async function POST(request: Request) {
  try {
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Paket atau akun bot tidak valid." }, { status: 400 });
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Login member wajib dilakukan." }, { status: 401 });

    const db = getSupabaseAdmin();
    const { data: profile, error: profileError } = await db.schema("rss").from("member_profiles")
      .select("whatsapp").eq("user_id", user.id).maybeSingle();
    if (profileError) throw profileError;
    if (!profile?.whatsapp) return NextResponse.json({ error: "Nomor WhatsApp belum diatur pada profil." }, { status: 400 });
    const phone = normalizeMemberPhone(profile.whatsapp);
    const variants = [phone, `0${phone.slice(2)}`, phone.slice(2)];
    const { data: customers, error: customerError } = await db.from("bot_customers").select("id,phone").in("phone", variants);
    if (customerError) throw customerError;
    const customerIds = (customers || []).filter((customer) => {
      try { return normalizeMemberPhone(String(customer.phone || "")) === phone; } catch { return false; }
    }).map((customer) => customer.id);
    if (!customerIds.length) return NextResponse.json({ error: "Akun bot ini belum terhubung ke profil member." }, { status: 403 });
    const { data: bot, error: botError } = await db.from("bot_accounts")
      .select("id,nickname,expired_at,status").eq("id", parsed.data.botId).in("customer_id", customerIds).maybeSingle();
    if (botError) throw botError;
    if (!bot) return NextResponse.json({ error: "Akun bot tidak ditemukan pada member ini." }, { status: 404 });

    let planQuery = db.from("bot_renewal_packages").select("id,name,duration_days,price,is_active").eq("is_active", true).gt("price", 0);
    planQuery = parsed.data.packageId ? planQuery.eq("id", parsed.data.packageId) : planQuery.eq("name", parsed.data.packageName || "");
    const { data: plan, error: planError } = await planQuery.maybeSingle();
    if (planError) throw planError;
    if (!plan) return NextResponse.json({ error: "Paket ini tidak tersedia atau harganya belum diatur." }, { status: 400 });

    const subtotal = Number(plan.price);
    const code = parsed.data.promo.trim().toUpperCase();
    let discount = 0;
    if (code) {
      const { data: promo, error } = await db.schema("rss").from("promo_codes")
        .select("code,is_active,discount_type,discount_value,max_discount,min_purchase,usage_limit,usage_count,starts_at,ends_at,product_slugs")
        .eq("code", code).maybeSingle();
      if (error) throw error;
      if (!promo || !promo.is_active) throw new Error("Kode promo tidak valid atau tidak aktif.");
      if (Array.isArray(promo.product_slugs) && promo.product_slugs.length && !promo.product_slugs.includes("bot-bank-farm")) throw new Error("Kode promo tidak berlaku untuk perpanjangan bot.");
      const now = Date.now();
      if (promo.starts_at && now < Date.parse(promo.starts_at)) throw new Error("Promo belum mulai.");
      if (promo.ends_at && now > Date.parse(promo.ends_at)) throw new Error("Promo sudah berakhir.");
      if (promo.usage_limit !== null && Number(promo.usage_count) >= Number(promo.usage_limit)) throw new Error("Kuota promo habis.");
      if (subtotal < Number(promo.min_purchase || 0)) throw new Error("Minimal transaksi promo belum terpenuhi.");
      discount = promo.discount_type === "percent" ? Math.round(subtotal * Number(promo.discount_value) / 100) : Number(promo.discount_value);
      if (promo.max_discount !== null) discount = Math.min(discount, Number(promo.max_discount));
      discount = Math.max(0, Math.min(subtotal, discount));
    }
    const amount = subtotal - discount;
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Total perpanjangan tidak valid.");

    const { data: renewal, error: insertError } = await db.from("bot_subscription_renewals").insert({
      user_id: user.id,
      bot_account_id: bot.id,
      package_name: plan.name,
      duration_days: Number(plan.duration_days),
      amount,
      promo_code: code || null,
    }).select("id").single();
    if (insertError) throw insertError;
    let payment;
    try {
      payment = await createKipayTransaction(amount, `Bot renewal ${bot.nickname} ${renewal.id.slice(0, 8)}`);
    } catch (error) {
      await db.from("bot_subscription_renewals").update({ payment_status: "failed" }).eq("id", renewal.id);
      throw error;
    }
    const paymentUrl = kipayQrPath(payment.trx_id);
    const { error: updateError } = await db.from("bot_subscription_renewals").update({
      payment_reference: payment.trx_id,
      payment_provider_total: Number(payment.amount),
      payment_url: paymentUrl,
    }).eq("id", renewal.id);
    if (updateError) throw updateError;
    return NextResponse.json({ success: true, renewalId: renewal.id, botName: bot.nickname, packageName: plan.name, amount, paymentTotal: Number(payment.amount), paymentUrl, expiresAt: payment.expires_at || null });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal membuat transaksi perpanjangan." }, { status: 400 });
  }
}

export async function GET(request: Request) {
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Login member wajib dilakukan." }, { status: 401 });
    const id = new URL(request.url).searchParams.get("id");
    if (!id || !z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "ID transaksi tidak valid." }, { status: 400 });
    const { data, error } = await getSupabaseAdmin().from("bot_subscription_renewals")
      .select("id,package_name,amount,payment_status,paid_at,bot_account_id").eq("id", id).eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Transaksi tidak ditemukan." }, { status: 404 });
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal membaca status." }, { status: 500 });
  }
}
