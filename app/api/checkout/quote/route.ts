import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json({ error: "Silakan hitung harga melalui halaman Order RSS terbaru." }, { status: 410, headers: { "Cache-Control": "no-store" } });
}
