import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// The former generic RSS checkout selected suppliers dynamically and is no longer
// used. RSS orders go through /api/rss/orders so FAST/SLOW routing stays explicit.
export async function POST() {
  return NextResponse.json({ error: "Checkout ini sudah diperbarui. Silakan gunakan halaman Order RSS." }, { status: 410, headers: { "Cache-Control": "no-store" } });
}
