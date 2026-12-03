import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { verifyAdminSession } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";
const KEYS = Array.from({ length: 5 }, (_, i) => `giveaway_prize_${i + 1}`);

export async function GET() {
  try {
    const { data, error } = await getSupabaseAdmin()
      .schema("rss").from("site_settings").select("setting_key,setting_value").in("setting_key", KEYS);
    if (error) throw error;
    const values = Object.fromEntries((data || []).map((row) => [row.setting_key, row.setting_value]));
    return NextResponse.json({ images: KEYS.map((key) => values[key] || null) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal memuat foto hadiah." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Akses admin ditolak." }, { status: 401 });
  try {
    const form = await request.formData();
    const slot = Number(form.get("slot"));
    const file = form.get("file");
    if (!Number.isInteger(slot) || slot < 1 || slot > 5) throw new Error("Slot foto harus 1 sampai 5.");
    if (!(file instanceof File)) throw new Error("Pilih gambar terlebih dahulu.");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Gunakan JPG, PNG, atau WEBP.");
    if (file.size > 8 * 1024 * 1024) throw new Error("Ukuran gambar maksimal 8 MB.");
    const db = getSupabaseAdmin();
    const key = KEYS[slot - 1];
    const { data: old } = await db.schema("rss").from("site_settings").select("setting_value").eq("setting_key", key).maybeSingle();
    const oldUrl = typeof old?.setting_value === "string" ? old.setting_value : "";
    const oldPath = oldUrl.match(/\/storage\/v1\/object\/public\/ajra-media\/([^?]+)/)?.[1];
    const ext = file.type === "image/jpeg" ? "jpg" : file.type.split("/")[1];
    const path = `giveaway/${slot}-${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await db.storage.from("ajra-media").upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) throw uploadError;
    const { data: publicData } = db.storage.from("ajra-media").getPublicUrl(path);
    const { error: saveError } = await db.schema("rss").from("site_settings").upsert({ setting_key: key, setting_value: publicData.publicUrl, updated_at: new Date().toISOString() }, { onConflict: "setting_key" });
    if (saveError) {
      await db.storage.from("ajra-media").remove([path]);
      throw saveError;
    }
    if (oldPath) await db.storage.from("ajra-media").remove([decodeURIComponent(oldPath)]);
    return NextResponse.json({ success: true, slot, url: publicData.publicUrl });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal menyimpan foto." }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  if (!verifyAdminSession(request)) return NextResponse.json({ error: "Akses admin ditolak." }, { status: 401 });
  try {
    const { slot } = await request.json();
    const n = Number(slot);
    if (!Number.isInteger(n) || n < 1 || n > 5) throw new Error("Slot foto tidak valid.");
    const db = getSupabaseAdmin();
    const key = KEYS[n - 1];
    const { data } = await db.schema("rss").from("site_settings").select("setting_value").eq("setting_key", key).maybeSingle();
    const url = typeof data?.setting_value === "string" ? data.setting_value : "";
    const path = url.match(/\/storage\/v1\/object\/public\/ajra-media\/([^?]+)/)?.[1];
    const { error } = await db.schema("rss").from("site_settings").delete().eq("setting_key", key);
    if (error) throw error;
    if (path) await db.storage.from("ajra-media").remove([decodeURIComponent(path)]);
    return NextResponse.json({ success: true, slot: n });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal menghapus foto." }, { status: 400 });
  }
}
