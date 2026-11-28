import { verifyAdminSession } from "@/lib/admin-auth";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { queueWhatsAppNotification } from "@/lib/whatsapp";

export async function POST(request: Request) {
  if (!verifyAdminSession(request)) {
    return NextResponse.json({ success: false, error: "Akses admin ditolak." }, { status: 401 });
  }
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("Konfigurasi Supabase server belum lengkap.");
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await db.from("whatsapp_notification_outbox")
      .select("order_id,event_key,recipient,message")
      .in("status", ["pending", "failed"])
      .order("created_at", { ascending: true })
      .limit(50);
    if (error) throw error;
    const results = await Promise.allSettled((data || []).map((event) => queueWhatsAppNotification({
      orderId: event.order_id,
      eventKey: event.event_key,
      recipient: event.recipient,
      message: event.message,
    })));
    const sent = results.filter((result) => result.status === "fulfilled" && result.value.sent).length;
    return NextResponse.json({ success: true, data: { attempted: results.length, sent } });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Gagal mengulang notifikasi." }, { status: 500 });
  }
}
