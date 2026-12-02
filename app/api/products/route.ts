import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { data, error } = await getSupabaseAdmin()
      .schema("rss").from("products")
      .select("code,name,price,price_kd_1,price_kd_2,price_kd_3,description,is_active")
      .eq("is_active", true)
      .order("code");

    if (error) {
      console.error("PRODUCT API ERROR:", error.message);

      return NextResponse.json(
        { error: "Gagal mengambil daftar produk." },
        { status: 500 },
      );
    }

    const kd = Number(new URL(request.url).searchParams.get("kd") || 0);
    const tier = kd >= 1 && kd <= 1959 ? 1 : kd >= 1960 && kd <= 1999 ? 2 : kd >= 2001 && kd <= 2011 ? 3 : 0;
    const priced = (data ?? []).map((row) => ({ ...row, price: Number((tier && row[`price_kd_${tier}`] != null) ? row[`price_kd_${tier}`] : row.price), kingdomTier: tier }));
    return NextResponse.json(
      { data: priced, kingdomTier: tier },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      },
    );
  } catch (error) {
    console.error("PRODUCT API ERROR:", error);

    return NextResponse.json(
      { error: "Terjadi kesalahan saat mengambil produk." },
      { status: 500 },
    );
  }
}
