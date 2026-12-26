import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getSupabaseAdmin();
    const [settingsResult, productsResult, fastStockResult, slowStockResult, termsResult] = await Promise.all([
      db.schema("rss").from("supplier_settings").select("supplier,is_active,maintenance_mode"),
      db.schema("rss").from("service_products").select("code,name,description,price,is_active,sort_order,service_code")
        .eq("is_active", true).order("sort_order").order("created_at"),
      db.schema("rss").from("winkyshop_vouchers").select("product_code").eq("status", "unused").is("reserved_order_id", null).is("deleted_at", null),
      db.schema("rss").from("oldcat_vouchers").select("product_code").eq("status", "unused").is("reserved_order_id", null).is("deleted_at", null),
      db.schema("rss").from("site_settings").select("setting_value").eq("setting_key", "rss_order_terms").maybeSingle(),
    ]);
    for (const result of [settingsResult, productsResult, fastStockResult, slowStockResult, termsResult]) if (result.error) throw result.error;
    const settings = new Map((settingsResult.data || []).map((row) => [String(row.supplier), row]));
    const fastStock = new Set((fastStockResult.data || []).map((row) => String(row.product_code)));
    const slowStock = new Set((slowStockResult.data || []).map((row) => String(row.product_code)));
    const services = (["fast", "slow"] as const).map((serviceCode) => {
      const supplierKey = serviceCode === "fast" ? "winkyshop" : "oldcat";
      const setting = settings.get(supplierKey);
      const maintenance = Boolean(setting?.maintenance_mode);
      const active = Boolean(setting?.is_active);
      const stock = serviceCode === "fast" ? fastStock : slowStock;
      const products = (productsResult.data || []).filter((item) => item.service_code === serviceCode).map((item) => ({
        code: String(item.code), name: String(item.name), description: String(item.description || ""), price: Number(item.price),
        available: active && !maintenance && stock.has(String(item.code)),
      }));
      return {
        code: serviceCode,
        name: serviceCode === "fast" ? "RSS FAST" : "RSS SLOW",
        description: serviceCode === "fast" ? "Pengiriman cepat" : "Pilihan harga lebih hemat",
        available: active && !maintenance && products.some((item) => item.available),
        status: maintenance ? "maintenance" : active ? "online" : "offline",
        products,
      };
    });
    const terms = termsResult.data?.setting_value || {};
    return NextResponse.json({ services, terms }, { headers: { "Cache-Control": "no-store, max-age=0" } });
  } catch (error) {
    console.error("RSS catalogue unavailable", error);
    return NextResponse.json({ error: "Daftar layanan belum dapat dimuat." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
