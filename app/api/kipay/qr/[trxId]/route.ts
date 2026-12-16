import { NextResponse } from "next/server";
import { getKipayConfig, isKipayTransactionId } from "@/lib/kipay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ trxId: string }> }) {
  try {
    const { trxId } = await context.params;
    if (!isKipayTransactionId(trxId)) return NextResponse.json({ error: "ID transaksi tidak valid." }, { status: 400 });
    const { apiKey, baseUrl } = getKipayConfig();
    const response = await fetch(`${baseUrl}/api/pay/${encodeURIComponent(apiKey)}/transactions/${encodeURIComponent(trxId)}/qr.png`, {
      headers: { Accept: "image/png" }, cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ error: "Gambar QRIS belum tersedia." }, { status: response.status });
    return new Response(await response.arrayBuffer(), { headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store, max-age=0" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal mengambil QRIS." }, { status: 500 });
  }
}
