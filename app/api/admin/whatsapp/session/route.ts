import { NextResponse } from 'next/server';
import { verifyAdminSession } from '@/lib/admin-auth';
import { getBaileysQr, getBaileysSession, startBaileysSession } from '@/lib/whatsapp-cloud';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });
  try { const session = await getBaileysSession(); const status = String(session.status || 'UNKNOWN'); const qrResult = status === 'SCAN_QR_CODE' ? await getBaileysQr().catch(() => null) : null; return NextResponse.json({ status, session, qr: typeof qrResult?.qr === 'string' ? qrResult.qr : null }); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'Gagal membaca status sesi Baileys.' }, { status: 502 }); }
}
export async function POST(request: Request) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: 'Akses admin ditolak.' }, { status: 401 });
  try { const session = await startBaileysSession(); return NextResponse.json({ success: true, session }); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : 'Gagal memulai Baileys.' }, { status: 502 }); }
}
