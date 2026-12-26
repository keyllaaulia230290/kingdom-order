import { getSupabaseAdmin } from "@/lib/supabase-admin";

export type RenewalPackage = {
  id: string;
  code: string;
  name: string;
  duration_days: number;
  price: number;
  is_active: boolean;
};

export type RenewalQuote = {
  package: RenewalPackage;
  botCount: number;
  subtotal: number;
  discount: number;
  total: number;
  promoCode: string | null;
};

export async function quoteBotRenewal(packageId: string, botIds: string[], promoInput: string): Promise<RenewalQuote> {
  const db = getSupabaseAdmin();
  const uniqueBotIds = [...new Set(botIds)];
  if (!uniqueBotIds.length || uniqueBotIds.length > 20) throw new Error("Pilih antara 1 sampai 20 bot untuk diperpanjang.");

  const [{ data: plan, error: planError }, { data: bots, error: botsError }] = await Promise.all([
    db.from("bot_renewal_packages").select("id,code,name,duration_days,price,is_active").eq("id", packageId).eq("is_active", true).maybeSingle(),
    db.from("bot_accounts").select("id").in("id", uniqueBotIds),
  ]);
  if (planError) throw planError;
  if (botsError) throw botsError;
  if (!plan || Number(plan.price) <= 0) throw new Error("Paket ini belum tersedia untuk checkout. Hubungi admin atau pilih paket lain.");
  if ((bots || []).length !== uniqueBotIds.length) throw new Error("Satu atau beberapa bot tidak ditemukan. Cari bot kembali lalu coba lagi.");

  const packageData: RenewalPackage = {
    id: String(plan.id), code: String(plan.code), name: String(plan.name),
    duration_days: Number(plan.duration_days), price: Number(plan.price), is_active: Boolean(plan.is_active),
  };
  const subtotal = packageData.price * uniqueBotIds.length;
  if (!Number.isSafeInteger(subtotal)) throw new Error("Subtotal perpanjangan tidak valid.");
  const promoCode = promoInput.trim().toUpperCase();
  let discount = 0;

  if (promoCode) {
    const { data: promo, error } = await db.schema("rss").from("promo_codes")
      .select("code,is_active,discount_type,discount_value,max_discount,min_purchase,usage_limit,usage_count,starts_at,ends_at,product_slugs")
      .eq("code", promoCode).maybeSingle();
    if (error) throw error;
    if (!promo || !promo.is_active) throw new Error("Kode promo tidak valid atau tidak aktif.");
    if (Array.isArray(promo.product_slugs) && promo.product_slugs.length && !promo.product_slugs.includes("bot-bank-farm")) {
      throw new Error("Kode promo tidak berlaku untuk perpanjangan bot.");
    }
    const now = Date.now();
    if (promo.starts_at && now < Date.parse(promo.starts_at)) throw new Error("Kode promo belum mulai berlaku.");
    if (promo.ends_at && now > Date.parse(promo.ends_at)) throw new Error("Masa berlaku kode promo sudah berakhir.");
    if (promo.usage_limit !== null && Number(promo.usage_count) >= Number(promo.usage_limit)) throw new Error("Kuota kode promo sudah habis.");
    if (subtotal < Number(promo.min_purchase || 0)) throw new Error("Minimal transaksi promo belum terpenuhi.");
    discount = promo.discount_type === "percent"
      ? Math.round(subtotal * Number(promo.discount_value) / 100)
      : Number(promo.discount_value);
    if (promo.max_discount !== null) discount = Math.min(discount, Number(promo.max_discount));
    discount = Math.max(0, Math.min(subtotal, discount));
  }

  const total = subtotal - discount;
  if (!Number.isSafeInteger(total) || total <= 0) throw new Error("Total pembayaran harus lebih dari Rp0.");
  return { package: packageData, botCount: uniqueBotIds.length, subtotal, discount, total, promoCode: promoCode || null };
}
