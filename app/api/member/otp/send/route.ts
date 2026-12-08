import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { deliverMemberOtp, hashOtp, makeOtp, normalizeMemberPhone } from "@/lib/member-otp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const input = z.object({ phone: z.string().min(8).max(20), name: z.string().trim().min(2).max(80).optional(), email: z.string().trim().email().max(160).optional().or(z.literal("")), mode: z.enum(["login", "register"]) });
export async function POST(request: Request) {
  try {
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Nomor WhatsApp atau nama tidak valid." }, { status: 400 });
    const phone = normalizeMemberPhone(parsed.data.phone);
    const db = getSupabaseAdmin();
    const { data: profiles } = await db.schema("rss").from("member_profiles").select("user_id,display_name,whatsapp").in("whatsapp", [phone, `0${phone.slice(2)}`, phone.slice(2)]).limit(2);
    if ((profiles || []).length > 1) return NextResponse.json({ error: "Nomor WhatsApp terhubung ke lebih dari satu profil. Hubungi admin." }, { status: 409 });
    const profile = profiles?.[0] || null;
    if (parsed.data.mode === "login" && !profile) return NextResponse.json({ error: "Nomor belum terdaftar. Silakan pilih daftar member." }, { status: 404 });
    if (parsed.data.mode === "register" && profile) return NextResponse.json({ error: "Nomor sudah terdaftar. Silakan login." }, { status: 409 });
    const { data: recent } = await db.schema("rss").from("member_otp_challenges").select("created_at").eq("phone", phone).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (recent && Date.now() - new Date(recent.created_at).getTime() < 60_000) return NextResponse.json({ error: "Tunggu 60 detik sebelum meminta kode baru." }, { status: 429 });
    const code = makeOtp();
    const { error } = await db.schema("rss").from("member_otp_challenges").insert({ phone, code_hash: hashOtp(phone, code), display_name: parsed.data.name || profile?.display_name || "", mode: parsed.data.mode, email: parsed.data.email || null, expires_at: new Date(Date.now() + 5 * 60_000).toISOString(), attempts: 0 });
    if (error) throw error;
    try { await deliverMemberOtp(phone, code); }
    catch (e) { await db.schema("rss").from("member_otp_challenges").delete().eq("phone", phone).eq("code_hash", hashOtp(phone, code)); throw e; }
    return NextResponse.json({ success: true, message: "Kode OTP dikirim ke WhatsApp dan berlaku 5 menit." });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Gagal mengirim OTP." }, { status: 400 }); }
}
