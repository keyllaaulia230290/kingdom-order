import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const { data, error } = await getSupabaseAdmin().schema("rss").from("site_settings").select("setting_key,setting_value").in("setting_key", ["store_name", "support_whatsapp", "max_kingdom", "member_enabled", "member_registration_enabled", "member_discount_percent", "deposit_cashback_percent", "member_popup_enabled", "member_popup_title", "member_popup_message"]);
    if (error) throw error;
    const settings = Object.fromEntries((data || []).map((row) => [row.setting_key, row.setting_value]));
    return NextResponse.json({ store_name: settings.store_name || "AJRASTORE", support_whatsapp: settings.support_whatsapp || process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "", max_kingdom: 2011,
      member_enabled: settings.member_enabled !== false,
      member_registration_enabled: settings.member_registration_enabled !== false,
      member_discount_percent: Number(settings.member_discount_percent ?? 10),
      deposit_cashback_percent: Number(settings.deposit_cashback_percent ?? 10),
      member_popup_enabled: settings.member_popup_enabled !== false,
      member_popup_title: settings.member_popup_title || "Gabung Member AJRASTORE",
      member_popup_message: settings.member_popup_message || "Nikmati diskon RSS member dan cashback deposit JraPay.",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Public settings error", error);
    return NextResponse.json({ store_name: "AJRASTORE", support_whatsapp: process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "", max_kingdom: 2011 });
  }
}
