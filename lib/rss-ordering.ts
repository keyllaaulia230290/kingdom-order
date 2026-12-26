import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServer } from "@/lib/supabase-server";
import { calculateRssTotals, isServicePriceOrder, supplierFor } from "./rss-rules.mjs";
export { parseGameTarget, supplierFor } from "./rss-rules.mjs";

export type RssServiceCode = "fast" | "slow";
export type ParsedGameTarget = { raw: string; player: string; guild: string; kingdom: number; x: number; y: number };
export type RssQuote = {
  subtotal: number;
  memberDiscount: number;
  promoDiscount: number;
  discount: number;
  tax: number;
  total: number;
  promoCode: string | null;
  isMember: boolean;
  isPlatinum: boolean;
};

const publicOrderErrors = [
  "Layanan ini sedang tidak tersedia.", "Paket ini sedang tidak tersedia.", "Paket yang dipilih tidak tersedia.",
  "Harga paket belum valid.", "Kode promo tidak valid atau tidak aktif.", "Kode promo tidak berlaku untuk paket ini.",
  "Kode promo belum mulai berlaku.", "Masa berlaku kode promo sudah berakhir.", "Kuota kode promo sudah habis.",
  "Minimal transaksi untuk promo ini belum terpenuhi.",
  "Nama castle RSS FAST maksimal 12 karakter sesuai format game.",
  "Harga paket layanan tidak sesuai.",
];

export function publicRssError(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return publicOrderErrors.includes(message) ? message : "Pesanan belum dapat diproses. Silakan coba kembali.";
}

export async function getMemberContext() {
  const auth = await getSupabaseServer();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return { memberId: null as string | null, balance: 0 };
  const db = (await import("@/lib/supabase-admin")).getSupabaseAdmin();
  const { data, error } = await db.schema("rss").from("member_wallets").select("balance").eq("user_id", user.id).maybeSingle();
  if (error) throw error;
  return { memberId: user.id, balance: Number(data?.balance || 0) };
}

export async function checkServiceAvailability(db: SupabaseClient, service: RssServiceCode, productCode?: string) {
  const supplier = supplierFor(service);
  const { data: settings, error: settingsError } = await db.schema("rss").from("supplier_settings")
    .select("is_active,maintenance_mode").eq("supplier", supplier).maybeSingle();
  if (settingsError) throw settingsError;
  if (!settings?.is_active || settings.maintenance_mode) return { available: false as const, reason: "service_unavailable" as const };
  if (productCode) {
    const table = supplier === "winkyshop" ? "winkyshop_vouchers" : "oldcat_vouchers";
    const { count, error } = await db.schema("rss").from(table).select("id", { count: "exact", head: true })
      .eq("product_code", productCode).eq("status", "unused").is("reserved_order_id", null).is("deleted_at", null);
    if (error) throw error;
    if (!count) return { available: false as const, reason: "out_of_stock" as const };
  }
  return { available: true as const, supplier };
}

export async function quoteRssOrder(db: SupabaseClient, input: {
  serviceCode: RssServiceCode;
  productCode: string;
  kingdom: number;
  promo?: string;
  memberId: string | null;
  memberBalance: number;
}): Promise<RssQuote & { productName: string; price: number }> {
  const availability = await checkServiceAvailability(db, input.serviceCode, input.productCode);
  if (!availability.available) throw new Error(availability.reason === "out_of_stock" ? "Paket ini sedang tidak tersedia." : "Layanan ini sedang tidak tersedia.");
  const { data: product, error } = await db.schema("rss").from("service_products")
    .select("code,name,price,is_active").eq("service_code", input.serviceCode).eq("code", input.productCode).maybeSingle();
  if (error) throw error;
  if (!product || !product.is_active) throw new Error("Paket yang dipilih tidak tersedia.");
  if (!Number.isSafeInteger(Number(product.price)) || Number(product.price) <= 0) throw new Error("Harga paket belum valid.");
  const otherService: RssServiceCode = input.serviceCode === "fast" ? "slow" : "fast";
  const { data: pairedProduct, error: pairedError } = await db.schema("rss").from("service_products")
    .select("price").eq("service_code", otherService).eq("code", input.productCode).maybeSingle();
  if (pairedError) throw pairedError;
  if (!isServicePriceOrder(input.serviceCode, Number(product.price), pairedProduct ? Number(pairedProduct.price) : null)) throw new Error("Harga paket layanan tidak sesuai.");
  const subtotal = Number(product.price);
  const isMember = Boolean(input.memberId);
  const promoCode = (input.promo || "").trim().toUpperCase();
  let promoDiscountRaw = 0;
  if (promoCode) {
    const { data: promo, error: promoError } = await db.schema("rss").from("promo_codes").select("*").eq("code", promoCode).maybeSingle();
    if (promoError) throw promoError;
    if (!promo || !promo.is_active) throw new Error("Kode promo tidak valid atau tidak aktif.");
    if (Array.isArray(promo.product_slugs) && promo.product_slugs.length && !promo.product_slugs.includes(input.productCode)) throw new Error("Kode promo tidak berlaku untuk paket ini.");
    const now = Date.now();
    if (promo.starts_at && now < Date.parse(promo.starts_at)) throw new Error("Kode promo belum mulai berlaku.");
    if (promo.ends_at && now > Date.parse(promo.ends_at)) throw new Error("Masa berlaku kode promo sudah berakhir.");
    if (promo.usage_limit !== null && Number(promo.usage_count) >= Number(promo.usage_limit)) throw new Error("Kuota kode promo sudah habis.");
    if (subtotal < Number(promo.min_purchase || 0)) throw new Error("Minimal transaksi untuk promo ini belum terpenuhi.");
    promoDiscountRaw = promo.discount_type === "percent" ? Math.round(subtotal * Number(promo.discount_value) / 100) : Number(promo.discount_value);
    if (promo.max_discount !== null) promoDiscountRaw = Math.min(promoDiscountRaw, Number(promo.max_discount));
  }
  const totals = calculateRssTotals({ subtotal, isMember, memberBalance: input.memberBalance, promoDiscountRaw });
  return { productName: String(product.name), price: subtotal, subtotal, ...totals, promoCode: promoCode || null, isMember };
}
