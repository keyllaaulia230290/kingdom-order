import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const { data, error } = await getSupabaseAdmin().schema("rss").from("site_settings").select("setting_key,setting_value").in("setting_key", ["store_name", "support_whatsapp", "max_kingdom", "member_enabled", "member_registration_enabled", "member_discount_percent", "deposit_cashback_percent", "member_popup_enabled", "member_popup_title", "member_popup_message", "bot_help_max_kingdom", "bot_help_monthly_price", "bot_war_price_week", "bot_war_price_month", "bot_war_trial_duration_minutes", "site_logo_url", "site_favicon_url", "site_description", "site_hero_title", "site_hero_subtitle", "site_owner_image_url", "site_cs_image_url", "site_footer_text", "site_instagram_url", "site_tiktok_url"]);
    if (error) throw error;
    const settings = Object.fromEntries((data || []).map((row) => [row.setting_key, row.setting_value]));
    return NextResponse.json({ store_name: settings.store_name || "AJRAGAMING", support_whatsapp: settings.support_whatsapp || process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "", max_kingdom: 2011, bot_help_max_kingdom: Number(settings.bot_help_max_kingdom ?? 2012), bot_help_monthly_price: Number(settings.bot_help_monthly_price ?? 250000), bot_war_price_week: Number(settings.bot_war_price_week ?? 10000), bot_war_price_month: Number(settings.bot_war_price_month ?? 30000), bot_war_trial_duration_minutes: Number(settings.bot_war_trial_duration_minutes ?? 60),
      member_enabled: settings.member_enabled !== false,
      member_registration_enabled: settings.member_registration_enabled !== false,
      member_discount_percent: 15,
      deposit_cashback_percent: 10,
      member_popup_enabled: settings.member_popup_enabled !== false,
      member_popup_title: settings.member_popup_title || "Gabung Member AJRAGAMING",
      member_popup_message: settings.member_popup_message || "Nikmati diskon RSS member dan cashback deposit JraPay.",
      site_logo_url: settings.site_logo_url === "/ajra-mark.png" || !settings.site_logo_url ? "/optimized/ajra-mark.webp" : settings.site_logo_url, site_favicon_url: settings.site_favicon_url || "/ajra-favicon.png",
      site_description: settings.site_description || "Solusi kebutuhan Lords Mobile dalam satu tempat.", site_hero_title: settings.site_hero_title || "AJRAGAMING",
      site_hero_subtitle: settings.site_hero_subtitle || "Layanan Lords Mobile dalam satu ekosistem.", site_owner_image_url: settings.site_owner_image_url === "/owner-ajra.jpg" || !settings.site_owner_image_url ? "/optimized/owner-ajra.webp" : settings.site_owner_image_url,
      site_cs_image_url: settings.site_cs_image_url || "/art-cs.jpg", site_footer_text: settings.site_footer_text || "Layanan RSS, bot, jual beli akun, dan dukungan pelanggan.",
      site_instagram_url: settings.site_instagram_url || "https://www.instagram.com/ajrastoree/", site_tiktok_url: settings.site_tiktok_url || "https://www.tiktok.com/@ajramarketlm",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Public settings error", error);
    return NextResponse.json({ store_name: "AJRAGAMING", support_whatsapp: process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "", max_kingdom: 2011, bot_help_max_kingdom: 2012, bot_help_monthly_price: 250000, bot_war_price_week: 10000, bot_war_price_month: 30000, bot_war_trial_duration_minutes: 60 });
  }
}
