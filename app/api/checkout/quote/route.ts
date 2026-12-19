import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getSupabaseServer } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";
const PLATINUM_MIN_BALANCE = 250_000;
const PLATINUM_DISCOUNT_PERCENT = 15;
const schema = z.object({ items: z.array(z.object({ productCode: z.string().trim().min(1).max(80), kingdom: z.number().int().min(1).max(2011).refine((v) => v !== 2000, "KD 2000 tidak tersedia.") })).min(1).max(20), promo: z.string().trim().max(40).optional().default("") });
export async function POST(request: Request) {
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Data ringkasan checkout tidak valid." }, { status: 400 });
    const db = getSupabaseAdmin();
    const auth = await getSupabaseServer();
    const { data: { user } } = await auth.auth.getUser();
    const memberId = user?.id ?? null;
    const codes = [...new Set(parsed.data.items.map((item) => item.productCode))];
    const { data: products, error: productError } = await db.schema("rss").from("products").select("code,price,price_kd_1,price_kd_2,price_kd_3,is_active").in("code", codes);
    if (productError) throw productError;
    const productMap = new Map((products || []).map((p) => [String(p.code), p]));
    const subtotal = parsed.data.items.reduce((sum, item) => {
      const product = productMap.get(item.productCode);
      if (!product?.is_active) throw new Error(`Paket ${item.productCode} tidak tersedia.`);
      const kd = item.kingdom; const tier = kd <= 1959 ? 1 : kd <= 1999 ? 2 : kd >= 2001 ? 3 : 0; if (!tier) throw new Error(`KD ${kd} tidak tersedia.`); const tierPrice = product[`price_kd_${tier}`]; return sum + Number(tierPrice ?? product.price ?? 0);
    }, 0);
    let balance = 0;
    if (memberId) {
      const { data: wallet, error: walletError } = await db.schema("rss").from("member_wallets").select("balance").eq("user_id", memberId).maybeSingle();
      if (walletError) throw walletError;
      balance = Number(wallet?.balance || 0);
    }
    const isPlatinum = Boolean(memberId && balance >= PLATINUM_MIN_BALANCE);
    const memberDiscount = isPlatinum ? Math.round(subtotal * PLATINUM_DISCOUNT_PERCENT / 100) : 0;
    let promoDiscount = 0;
    let promoCode: string | null = null;
    const code = parsed.data.promo.trim().toUpperCase();
    if (code) {
      const { data: promo, error } = await db.schema("rss").from("promo_codes").select("*").eq("code", code).maybeSingle();
      if (error) throw error;
      if (!promo || !promo.is_active) throw new Error("Kode promo tidak valid atau tidak aktif.");
      if (Array.isArray(promo.product_slugs) && promo.product_slugs.length && parsed.data.items.some((item) => !promo.product_slugs.includes(String(item.productCode)))) throw new Error("Kode promo tidak berlaku untuk salah satu produk di keranjang.");
      const now = Date.now();
      if (promo.starts_at && now < new Date(promo.starts_at).getTime()) throw new Error("Kode promo belum mulai berlaku.");
      if (promo.ends_at && now > new Date(promo.ends_at).getTime()) throw new Error("Masa berlaku kode promo sudah berakhir.");
      if (promo.usage_limit !== null && Number(promo.usage_count) >= Number(promo.usage_limit)) throw new Error("Kuota kode promo sudah habis.");
      if (subtotal < Number(promo.min_purchase || 0)) throw new Error(`Minimal transaksi untuk promo ini Rp${Number(promo.min_purchase).toLocaleString("id-ID")}.`);
      promoDiscount = promo.discount_type === "percent" ? Math.round(subtotal * Number(promo.discount_value) / 100) : Number(promo.discount_value);
      if (promo.max_discount !== null) promoDiscount = Math.min(promoDiscount, Number(promo.max_discount));
      promoDiscount = Math.max(0, Math.min(Math.max(0, subtotal - memberDiscount), promoDiscount));
      promoCode = code;
    }
    const discount = memberDiscount + promoDiscount;
    const tax = Math.round(subtotal * 0.02);
    const total = subtotal - discount + tax;
    return NextResponse.json({ subtotal, memberDiscount, promoDiscount, discount, tax, total, promoCode, isMember: Boolean(memberId), isPlatinum, balance, platinumMinimumBalance: PLATINUM_MIN_BALANCE, memberDiscountPercent: isPlatinum ? PLATINUM_DISCOUNT_PERCENT : 0 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal menghitung total." }, { status: 400 });
  }
}
