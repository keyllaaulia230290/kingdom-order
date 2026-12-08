import { NextResponse } from "next/server";
import { verifyAdminSession } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Akses admin ditolak." }, { status: 401 });
  const { data, error } = await getSupabaseAdmin().from("whatsapp_conversations")
    .select("wa_id,state,context,is_human_handoff,last_message_at,updated_at")
    .order("last_message_at", { ascending: false }).limit(300);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}
export async function PATCH(request: Request) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Akses admin ditolak." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const waId = String(body.wa_id || "").replace(/\D/g, "");
  const action = String(body.action || "");
  if (!/^62\d{8,13}$/.test(waId) || !["release_handoff", "reset"].includes(action)) return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  const patch = action === "release_handoff" ? { is_human_handoff: false, state: "idle", context: {}, updated_at: new Date().toISOString() } : { is_human_handoff: false, state: "idle", context: {}, updated_at: new Date().toISOString() };
  const { error } = await getSupabaseAdmin().from("whatsapp_conversations").update(patch).eq("wa_id", waId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
