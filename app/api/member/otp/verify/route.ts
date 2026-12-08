import { NextResponse } from "next/server";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getSupabaseServer } from "@/lib/supabase-server";
import { normalizeMemberPhone, verifyOtpHash } from "@/lib/member-otp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const input = z.object({ phone: z.string().min(8).max(20), code: z.string().regex(/^\d{6}$/), name: z.string().trim().min(2).max(80).optional(), mode: z.enum(["login", "register"]) });
export async function POST(request: Request) {
  try {
    const parsed = input.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Kode OTP tidak valid." }, { status: 400 });
    const phone = normalizeMemberPhone(parsed.data.phone);
    const db = getSupabaseAdmin();
    const { data: challenge, error: challengeError } = await db.schema("rss").from("member_otp_challenges").select("id,code_hash,display_name,email,mode,expires_at,attempts").eq("phone", phone).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (challengeError) throw challengeError;
    if (!challenge || challenge.mode !== parsed.data.mode || new Date(challenge.expires_at).getTime() < Date.now()) return NextResponse.json({ error: "OTP sudah kedaluwarsa atau belum diminta." }, { status: 400 });
    if (Number(challenge.attempts) >= 5) return NextResponse.json({ error: "Batas percobaan OTP tercapai. Minta kode baru." }, { status: 429 });
    if (!verifyOtpHash(phone, parsed.data.code, challenge.code_hash)) {
      await db.schema("rss").from("member_otp_challenges").update({ attempts: Number(challenge.attempts) + 1 }).eq("id", challenge.id);
      return NextResponse.json({ error: "Kode OTP salah." }, { status: 400 });
    }
    const { data: profiles } = await db.schema("rss").from("member_profiles").select("user_id,display_name,whatsapp,email").in("whatsapp", [phone, `0${phone.slice(2)}`, phone.slice(2)]).limit(2);
    if ((profiles || []).length > 1) return NextResponse.json({ error: "Nomor WhatsApp terhubung ke lebih dari satu profil. Hubungi admin." }, { status: 409 });
    const existing = profiles?.[0] || null;
    let userId = existing?.user_id as string | undefined;
    const password = randomBytes(32).toString("base64url");
    let loginEmail = `wa-${phone}@members.ajragaming.invalid`;
    if (parsed.data.mode === "register") {
      if (existing) return NextResponse.json({ error: "Nomor sudah terdaftar. Silakan login." }, { status: 409 });
      const { data: created, error } = await db.auth.admin.createUser({ email: loginEmail, password, email_confirm: true, user_metadata: { display_name: parsed.data.name || challenge.display_name || "Member", whatsapp: phone, auth_method: "whatsapp_otp" } });
      if (error) throw error;
      userId = created.user.id;
    } else {
      if (!userId) return NextResponse.json({ error: "Akun member tidak ditemukan." }, { status: 404 });
      const { data: authUser, error: getUserError } = await db.auth.admin.getUserById(userId);
      if (getUserError || !authUser.user?.email) throw getUserError || new Error("Akun member tidak memiliki alamat login.");
      loginEmail = authUser.user.email;
      const { error } = await db.auth.admin.updateUserById(userId, { password });
      if (error) throw error;
    }
    if (!userId) throw new Error("Tidak dapat mengidentifikasi akun member.");
    const displayName = parsed.data.name || challenge.display_name || existing?.display_name || "Member";
    const { error: profileError } = await db.schema("rss").from("member_profiles").upsert({ user_id: userId, display_name: displayName, whatsapp: phone, email: challenge.email || existing?.email || null, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (profileError) throw profileError;
    await db.schema("rss").from("member_wallets").upsert({ user_id: userId, balance: 0 }, { onConflict: "user_id", ignoreDuplicates: true });
    await db.schema("rss").from("member_otp_challenges").delete().eq("phone", phone);
    const auth = await getSupabaseServer();
    const { error: loginError } = await auth.auth.signInWithPassword({ email: loginEmail, password });
    if (loginError) throw loginError;
    return NextResponse.json({ success: true, message: "Nomor WhatsApp berhasil diverifikasi." });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Verifikasi OTP gagal." }, { status: 400 }); }
}
