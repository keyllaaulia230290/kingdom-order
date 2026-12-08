import { NextResponse } from "next/server";
import { getBuatQrisConfig } from "@/lib/buatqris-config";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    let amount = Number(body.amount);
    if (body.packageName) {
      const packagePrices: Record<string, number> = { "1 Bulan": 25000, "3 Bulan": 75000, "6 Bulan": 135000, "1 Tahun": 200000, Permanent: 400000 };
      const subtotal = packagePrices[String(body.packageName)];
      if (!subtotal) return NextResponse.json({ success:false, error:"Paket bot tidak dikenal." }, { status:400 });
      amount = subtotal;
      const code = String(body.promoCode || "").trim().toUpperCase();
      if (code) {
        const db = getSupabaseAdmin();
        const { data: promo, error } = await db.schema("rss").from("promo_codes").select("code,is_active,discount_type,discount_value,max_discount,min_purchase,usage_limit,usage_count,starts_at,ends_at,product_slugs").eq("code",code).maybeSingle();
        if (error) throw error;
        if (!promo || !promo.is_active) throw new Error("Kode promo tidak valid atau tidak aktif.");
        if (Array.isArray(promo.product_slugs) && promo.product_slugs.length && !promo.product_slugs.includes("bot-bank-farm")) throw new Error("Kode promo tidak berlaku untuk paket Bot Bank/Farm.");
        const now = Date.now();
        if (promo.starts_at && now < new Date(promo.starts_at).getTime()) throw new Error("Kode promo belum mulai berlaku.");
        if (promo.ends_at && now > new Date(promo.ends_at).getTime()) throw new Error("Masa berlaku kode promo sudah berakhir.");
        if (promo.usage_limit !== null && Number(promo.usage_count) >= Number(promo.usage_limit)) throw new Error("Kuota kode promo sudah habis.");
        if (subtotal < Number(promo.min_purchase || 0)) throw new Error("Minimal transaksi promo belum terpenuhi.");
        let discount = promo.discount_type === "percent" ? Math.round(subtotal * Number(promo.discount_value) / 100) : Number(promo.discount_value);
        if (promo.max_discount !== null) discount = Math.min(discount,Number(promo.max_discount));
        amount = subtotal - Math.max(0,Math.min(subtotal,discount));
      }
    }

    if (!amount || amount <= 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Amount tidak valid",
        },
        { status: 400 },
      );
    }

    const { accountId, secretToken, baseUrl } = getBuatQrisConfig();

    if (!accountId || !secretToken) {
      return NextResponse.json(
        {
          success: false,
          error: "Konfigurasi payment gateway belum lengkap",
        },
        { status: 500 },
      );
    }

    const response = await fetch(
      baseUrl,
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          action: "api_create_qris",
          account_id: accountId,
          secret_token: secretToken,
          amount: String(amount),
          description:
            body.description || "AJRAGAMING Bot Service",
          qris_method: "qris_two",
        }),
      },
    );

    const result = await response.json();

    console.log("BuatQris create:", result);

    if (!response.ok || !result.success) {
      return NextResponse.json(
        {
          success: false,
          error:
            result.message ||
            result.error ||
            "Gagal membuat QRIS",
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      data: result.data,
    });
  } catch (error) {
    console.error("CREATE QRIS ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Terjadi kesalahan server",
      },
      { status: 400 },
    );
  }
}
