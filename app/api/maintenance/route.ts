import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db.schema("rss").from("site_settings").select("setting_value").eq("setting_key", "maintenance_mode").maybeSingle();
    if (error) throw error;
    const value = data?.setting_value ?? { enabled: false };
    return NextResponse.json({ maintenance: value }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Maintenance status error:", error);
    // Fail open: a settings/database outage must not unexpectedly block customers.
    return NextResponse.json({ maintenance: { enabled: false } }, { headers: { "Cache-Control": "no-store" } });
  }
}
