import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";

export const dynamic = "force-dynamic";
const schema = z.object({
  store_name: z.string().trim().min(2).max(80), support_whatsapp: z.string().trim().max(20), max_kingdom: z.literal(2011),
  bot_help_max_kingdom: z.number().int().min(1).max(2012), bot_help_monthly_price: z.number().int().min(1000).max(10000000),
  bot_war_price_week: z.number().int().min(1000).max(10000000), bot_war_price_month: z.number().int().min(1000).max(10000000), bot_war_trial_duration_minutes: z.number().int().min(15).max(180),
  member_enabled: z.boolean(), member_registration_enabled: z.boolean(), member_discount_percent: z.number().min(0).max(50),
  deposit_cashback_percent: z.number().min(0).max(30), minimum_deposit: z.number().int().min(1000).max(10000000),
  member_popup_enabled: z.boolean(), member_popup_title: z.string().trim().min(3).max(100), member_popup_message: z.string().trim().min(3).max(300),
  site_logo_url: z.string().trim().max(500), site_favicon_url: z.string().trim().max(500), site_description: z.string().trim().max(300),
  site_hero_title: z.string().trim().max(120), site_hero_subtitle: z.string().trim().max(300), site_owner_image_url: z.string().trim().max(500),
  site_cs_image_url: z.string().trim().max(500), site_footer_text: z.string().trim().max(500), site_instagram_url: z.string().trim().max(500), site_tiktok_url: z.string().trim().max(500),
});

export async function GET() {
  if (!(await isQolbiAjraAuthorized())) return NextResponse.json({ error: "Tidak memiliki akses." }, { status: 403 });
  const db = getSupabaseAdmin();
  const { data, error } = await db.schema("rss").from("site_settings").select("setting_key,setting_value");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const values = Object.fromEntries((data || []).map((row) => [row.setting_key, row.setting_value]));
  return NextResponse.json({ settings: {
    store_name: values.store_name ?? "AJRAGAMING",
    support_whatsapp: values.support_whatsapp ?? "",
    max_kingdom: 2011,
    bot_help_max_kingdom: Number(values.bot_help_max_kingdom ?? 2012),
    bot_help_monthly_price: Number(values.bot_help_monthly_price ?? 250000),
    bot_war_price_week: Number(values.bot_war_price_week ?? 10000),
    bot_war_price_month: Number(values.bot_war_price_month ?? 30000),
    bot_war_trial_duration_minutes: Number(values.bot_war_trial_duration_minutes ?? 60),
    member_enabled: values.member_enabled !== false,
    member_registration_enabled: values.member_registration_enabled !== false,
    member_discount_percent: Number(values.member_discount_percent ?? 10),
    deposit_cashback_percent: Number(values.deposit_cashback_percent ?? 10),
    minimum_deposit: Number(values.minimum_deposit ?? 20000),
    member_popup_enabled: values.member_popup_enabled !== false,
    member_popup_title: values.member_popup_title ?? "Gabung Member AJRAGAMING",
    member_popup_message: values.member_popup_message ?? "Nikmati diskon RSS member dan cashback deposit JraPay.",
    site_logo_url: values.site_logo_url ?? "/ajra-mark.png", site_favicon_url: values.site_favicon_url ?? "/ajra-favicon.png",
    site_description: values.site_description ?? "Solusi kebutuhan Lords Mobile dalam satu tempat.",
    site_hero_title: values.site_hero_title ?? "AJRAGAMING", site_hero_subtitle: values.site_hero_subtitle ?? "Layanan Lords Mobile dalam satu ekosistem.",
    site_owner_image_url: values.site_owner_image_url ?? "/owner-ajra.jpg", site_cs_image_url: values.site_cs_image_url ?? "/art-cs.jpg",
    site_footer_text: values.site_footer_text ?? "Layanan RSS, bot, jual beli akun, dan dukungan pelanggan.",
    site_instagram_url: values.site_instagram_url ?? "https://www.instagram.com/ajrastoree/", site_tiktok_url: values.site_tiktok_url ?? "https://www.tiktok.com/@ajramarketlm",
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
    { setting_key: "bot_help_max_kingdom", setting_value: parsed.data.bot_help_max_kingdom },
    { setting_key: "bot_help_monthly_price", setting_value: parsed.data.bot_help_monthly_price },
    { setting_key: "bot_war_price_week", setting_value: parsed.data.bot_war_price_week },
    { setting_key: "bot_war_price_month", setting_value: parsed.data.bot_war_price_month },
    { setting_key: "bot_war_trial_duration_minutes", setting_value: parsed.data.bot_war_trial_duration_minutes },
    ...Object.entries(parsed.data).filter(([key]) => key.startsWith("member_") || key.startsWith("deposit_") || key.startsWith("site_") || key === "minimum_deposit").map(([setting_key, setting_value]) => ({ setting_key, setting_value })),
  ];
  const { error } = await db.schema("rss").from("site_settings").upsert(rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })), { onConflict: "setting_key" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, settings: parsed.data });
}
