import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";

export const dynamic = "force-dynamic";
const schema = z.object({
  store_name: z.string().trim().min(2).max(80), support_whatsapp: z.string().trim().max(20), max_kingdom: z.literal(2011),
  member_enabled: z.boolean(), member_registration_enabled: z.boolean(), member_discount_percent: z.number().min(0).max(50),
  deposit_cashback_percent: z.number().min(0).max(30), minimum_deposit: z.number().int().min(1000).max(10000000),
  member_popup_enabled: z.boolean(), member_popup_title: z.string().trim().min(3).max(100), member_popup_message: z.string().trim().min(3).max(300),
});

export async function GET() {
  if (!(await isQolbiAjraAuthorized())) return NextResponse.json({ error: "Tidak memiliki akses." }, { status: 403 });
  const db = getSupabaseAdmin();
  const { data, error } = await db.schema("rss").from("site_settings").select("setting_key,setting_value");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const values = Object.fromEntries((data || []).map((row) => [row.setting_key, row.setting_value]));
  return NextResponse.json({ settings: {
    store_name: values.store_name ?? "AJRASTORE",
    support_whatsapp: values.support_whatsapp ?? "",
    max_kingdom: 2011,
    member_enabled: values.member_enabled !== false,
    member_registration_enabled: values.member_registration_enabled !== false,
    member_discount_percent: Number(values.member_discount_percent ?? 10),
    deposit_cashback_percent: Number(values.deposit_cashback_percent ?? 10),
    minimum_deposit: Number(values.minimum_deposit ?? 20000),
    member_popup_enabled: values.member_popup_enabled !== false,
    member_popup_title: values.member_popup_title ?? "Gabung Member AJRASTORE",
    member_popup_message: values.member_popup_message ?? "Nikmati diskon RSS member dan cashback deposit JraPay.",
  } }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest) {
  if (!(await isQolbiAjraAuthorized())) return NextResponse.json({ error: "Tidak memiliki akses." }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Pengaturan tidak valid." }, { status: 400 });
  const db = getSupabaseAdmin();
  const rows = [
    { setting_key: "store_name", setting_value: parsed.data.store_name },
    { setting_key: "support_whatsapp", setting_value: parsed.data.support_whatsapp },
    { setting_key: "max_kingdom", setting_value: 2011 },
    ...Object.entries(parsed.data).filter(([key]) => key.startsWith("member_") || key.startsWith("deposit_") || key === "minimum_deposit").map(([setting_key, setting_value]) => ({ setting_key, setting_value })),
  ];
  const { error } = await db.schema("rss").from("site_settings").upsert(rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), { onConflict: "setting_key" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, settings: parsed.data });
}
