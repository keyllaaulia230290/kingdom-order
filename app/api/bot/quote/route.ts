import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
const prices: Record<string, number> = { "1 Bulan": 25000, "3 Bulan": 75000, "6 Bulan": 130000, "1 Tahun": 200000, Permanent: 400000 };
const schema = z.object({ packageName: z.string().min(1).max(30), promo: z.string().trim().max(40).optional().default("") });
export async function POST(request: Request) {
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Data paket atau promo tidak valid." }, { status: 400 });
    const subtotal = prices[parsed.data.packageName];
    if (!subtotal) return NextResponse.json({ error: "Paket bot tidak dikenal." }, { status: 400 });
    const code = parsed.data.promo.trim().toUpperCase();
    if (!code) return NextResponse.json({ subtotal, discount: 0, total: subtotal, promoCode: null });
    const db = getSupabaseAdmin();
    const { data: promo, error } = await db.schema("rss").from("promo_codes").select("code,is_active,discount_type,discount_value,max_discount,min_purchase,usage_limit,usage_count,starts_at,ends_at,product_slugs").eq("code", code).maybeSingle();
    if (error) throw error;
    if (!promo || !promo.is_active) throw new Error("Kode promo tidak valid atau tidak aktif.");
    if (Array.isArray(promo.product_slugs) && promo.product_slugs.length && !promo.product_slugs.includes("bot-bank-farm")) throw new Error("Kode promo tidak berlaku untuk paket Bot Bank/Farm.");
    const now = Date.now();
    if (promo.starts_at && now < new Date(promo.starts_at).getTime()) throw new Error("Kode promo belum mulai berlaku.");
    if (promo.ends_at && now > new Date(promo.ends_at).getTime()) throw new Error("Masa berlaku kode promo sudah berakhir.");
    if (promo.usage_limit !== null && Number(promo.usage_count) >= Number(promo.usage_limit)) throw new Error("Kuota kode promo sudah habis.");
    if (subtotal < Number(promo.min_purchase || 0)) throw new Error(`Minimal transaksi untuk promo ini Rp${Number(promo.min_purchase).toLocaleString("id-ID")}.`);
    let discount = promo.discount_type === "percent" ? Math.round(subtotal * Number(promo.discount_value) / 100) : Number(promo.discount_value);
    if (promo.max_discount !== null) discount = Math.min(discount, Number(promo.max_discount));
    discount = Math.max(0, Math.min(subtotal, discount));
    return NextResponse.json({ subtotal, discount, total: subtotal - discount, promoCode: code });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal memeriksa kode promo." }, { status: 400 });
  }
}
