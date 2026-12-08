import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getSupabaseServer } from "@/lib/supabase-server";
import { queueWhatsAppNotification } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({ settings: z.record(z.string(), z.unknown()).optional() });

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Pengaturan trial tidak valid." }, { status: 400 });
  try {
    const auth = await getSupabaseServer();
    const { data: { user } } = await auth.auth.getUser();
    if (!user) return NextResponse.json({ success: false, error: "Login member wajib dilakukan." }, { status: 401 });
    const db = getSupabaseAdmin();
    const { data: profile, error: profileError } = await db.schema("rss").from("member_profiles").select("display_name,whatsapp").eq("user_id", user.id).maybeSingle();
    if (profileError) throw profileError;
    const name = String(profile?.display_name || "").trim();
    const whatsapp = String(profile?.whatsapp || "").replace(/\D/g, "").replace(/^0/, "62");
    if (name.length < 2 || !/^62\d{8,13}$/.test(whatsapp)) return NextResponse.json({ success: false, error: "Lengkapi profil nama dan WhatsApp terlebih dahulu." }, { status: 400 });
    const { data: existing, error: existingError } = await db.from("bot_war_trial_requests").select("id,status").eq("whatsapp", whatsapp).maybeSingle();
    if (existingError) throw existingError;
    if (existing) return NextResponse.json({ success: false, error: "Nomor WhatsApp ini sudah pernah mengajukan trial Bot War." }, { status: 409 });
    const { data, error } = await db.from("bot_war_trial_requests").insert({ name, whatsapp, settings: parsed.data.settings || {}, status: "pending" }).select("id").single();
    if (error) throw error;
    const admin = process.env.AJRA_ADMIN_WHATSAPP;
    if (admin) {
      try { await queueWhatsAppNotification({ orderId: data.id, eventKey: "bot-war-trial-admin", recipient: admin, message: `Permintaan trial BOT WAR baru\nNama: ${name}\nWhatsApp: +${whatsapp}\nID: ${data.id}\nDurasi trial: 1 jam setelah admin mengaktifkan.` }); }
      catch (notifyError) { console.error("Bot War trial admin notification failed", notifyError); }
    }
    return NextResponse.json({ success: true, message: "Permintaan trial terkirim. Admin akan menghubungi melalui WhatsApp jika trial disetujui." });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Gagal mengirim permintaan trial." }, { status: 500 });
  }
}
