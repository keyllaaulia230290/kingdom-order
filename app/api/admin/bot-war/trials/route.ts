import { NextResponse } from "next/server";
import { verifyAdminSession } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { normalizeWhatsAppPhone, sendWhatsAppText } from "@/lib/whatsapp-cloud";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Akses admin ditolak." }, { status: 401 });
  const db = getSupabaseAdmin();
  await db.from("bot_war_trial_requests").update({ status: "expired", updated_at: new Date().toISOString() }).eq("status", "active").lt("expires_at", new Date().toISOString());
  const { data, error } = await db.from("bot_war_trial_requests").select("*").order("created_at", { ascending: false }).limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}
export async function PATCH(request: Request) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Akses admin ditolak." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const id = String(body.id || ""); const action = String(body.action || "");
  if (!id || !["approve", "reject"].includes(action)) return NextResponse.json({ error: "Permintaan tidak valid." }, { status: 400 });
  const db = getSupabaseAdmin();
  const { data: row, error: readError } = await db.from("bot_war_trial_requests").select("id,name,whatsapp,status").eq("id", id).single();
  if (readError || !row) return NextResponse.json({ error: "Permintaan trial tidak ditemukan." }, { status: 404 });
  if (row.status !== "pending") return NextResponse.json({ error: "Permintaan ini sudah diproses." }, { status: 409 });
  const now = new Date();
  const { data: durationSetting } = await db.schema("rss").from("site_settings").select("setting_value").eq("setting_key", "bot_war_trial_duration_minutes").maybeSingle();
  const durationMinutes = Math.max(15, Math.min(180, Number(durationSetting?.setting_value ?? 60)));
  const update = action === "approve" ? { status: "active", starts_at: now.toISOString(), expires_at: new Date(now.getTime() + durationMinutes * 60 * 1000).toISOString() } : { status: "rejected" };
  const { error } = await db.from("bot_war_trial_requests").update(update).eq("id", id).eq("status", "pending");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const message = action === "approve" ? `Trial BOT WAR kamu sudah diaktifkan selama ${durationMinutes} menit. Masa trial dihitung sejak pesan ini dikirim.` : "Permintaan trial BOT WAR belum dapat disetujui. Silakan hubungi admin untuk informasi lebih lanjut.";
  try { await sendWhatsAppText(normalizeWhatsAppPhone(row.whatsapp), message); } catch (notifyError) { console.error("Trial decision notification failed", notifyError); }
  return NextResponse.json({ success: true });
}
