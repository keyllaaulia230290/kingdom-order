import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("products")
      .select("code,name,price,description,is_active")
      .eq("is_active", true)
      .order("code");

    if (error) {
      console.error("PRODUCT API ERROR:", error.message);

      return NextResponse.json(
        { error: "Gagal mengambil daftar produk." },
        { status: 500 },
      );
    }

    return NextResponse.json(
      { data: data ?? [] },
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
