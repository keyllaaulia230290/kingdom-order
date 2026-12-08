import { NextResponse } from "next/server";
import { verifyAdminSession } from "@/lib/admin-auth";
import { getWahaQr, getWahaSession, startWahaSession } from "@/lib/whatsapp-cloud";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Akses admin ditolak." }, { status: 401 });
  try {
    const session = await getWahaSession();
    const sessionData = session && typeof session === "object" ? session as Record<string, unknown> : {};
    const engineData = sessionData.engine && typeof sessionData.engine === "object"
      ? sessionData.engine as Record<string, unknown>
      : {};
    const status = String(sessionData.status || engineData.state || "UNKNOWN");
    let qr = null;
    if (status === "SCAN_QR_CODE") { try { qr = await getWahaQr(); } catch { qr = null; } }
    return NextResponse.json({ status, session, qr });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Gagal membaca sesi WAHA." }, { status: 502 }); }
}
export async function POST(request: Request) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Akses admin ditolak." }, { status: 401 });
  try { const session = await startWahaSession(); return NextResponse.json({ success: true, session }); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Gagal memulai sesi WAHA." }, { status: 502 }); }
}
