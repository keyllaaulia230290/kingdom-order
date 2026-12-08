import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().min(3).max(100),
  message: z.string().trim().min(5).max(500),
  estimated: z.string().trim().max(100).default("Kami akan segera kembali."),
});

export async function GET() {
  if (!(await isQolbiAjraAuthorized())) return NextResponse.json({ error: "Tidak diizinkan." }, { status: 403 });
  const db = getSupabaseAdmin();
  const { data, error } = await db.schema("rss").from("site_settings").select("setting_value").eq("setting_key", "maintenance_mode").maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ maintenance: data?.setting_value ?? { enabled: false, title: "Kami Sedang Melakukan Pemeliharaan", message: "AJRAGAMING sedang menjalani pemeliharaan sistem. Silakan kembali beberapa saat lagi.", estimated: "Kami akan segera kembali." } });
}

export async function PATCH(request: Request) {
  if (!(await isQolbiAjraAuthorized())) return NextResponse.json({ error: "Tidak diizinkan." }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Pengaturan tidak valid.", details: parsed.error.flatten() }, { status: 400 });
  const db = getSupabaseAdmin();
  const { error } = await db.schema("rss").from("site_settings").upsert({ setting_key: "maintenance_mode", setting_value: parsed.data, updated_at: new Date().toISOString() }, { onConflict: "setting_key" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, maintenance: parsed.data });
}
