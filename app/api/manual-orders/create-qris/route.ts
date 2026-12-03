import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { botHelpPackages, catalogProducts, parseTargetLine, rssManualPackages } from "@/lib/catalog";
import { getBuatQrisConfig } from "@/lib/buatqris-config";

const adminDb = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Konfigurasi server Supabase belum lengkap.");
  return createClient(url, key, { auth: { persistSession: false } });
};
const rupiah = (n: number) => Math.round(n);

function getAmount(slug: string, details: Record<string, unknown>) {
  if (slug === "rss-manual") {
    const targets = Array.isArray(details.targets) ? details.targets as { packageCode?: string; raw?: string }[] : [];
    if (!targets.length || targets.length > 20) throw new Error("Jumlah lokasi harus 1 sampai 20.");
    return targets.reduce((sum, target) => {
      const pack = rssManualPackages.find((p) => p.code === target.packageCode);
      if (!pack) throw new Error("Paket RSS tidak valid.");
      return sum + pack.price;
    }, 0);
  }
  if (slug === "bot-help") {
    const pack = botHelpPackages.find((p) => p.code === details.packageCode);
    if (!pack) throw new Error("Paket Bot Help tidak valid.");
    return pack.price;
  }
  if (slug === "full-prison-manual") {
    const heads = Number(details.heads);
    if (!Number.isInteger(heads) || heads < 1 || heads > 30) throw new Error("Jumlah kepala harus 1 sampai 30.");
    return heads * 1500;
  }
  if (slug === "gb-kills-manual") {
    const kills = Number(details.kills);
    if (!Number.isInteger(kills) || kills < 300 || kills % 100 !== 0) throw new Error("Kills minimal 300M dan harus kelipatan 100M.");
    return (kills / 100) * 5000;
  }
  throw new Error("Produk tidak mendukung checkout manual.");
}

function validateTarget(slug: string, details: Record<string, unknown>) {
  if (slug === "rss-manual") {
    const targets = Array.isArray(details.targets) ? details.targets as { raw?: string }[] : [];
    if (!targets.length || targets.length > 20) throw new Error("Jumlah lokasi harus 1 sampai 20.");
    for (const target of targets) { const parsed = parseTargetLine(String(target.raw || "")); if (!parsed) throw new Error("Format target RSS tidak valid."); if (parsed.kingdom < 1 || parsed.kingdom > 1950) throw new Error("Kingdom RSS harus berada pada rentang 1–1950."); }
  }
  if (slug === "full-prison-manual" || slug === "gb-kills-manual") {
    const parsed = parseTargetLine(String(details.target || ""));
    if (!parsed) throw new Error("Format target tidak valid. Gunakan [Guild]Nama K:Kingdom X:X Y:Y.");
    const max = slug === "full-prison-manual" ? 1950 : 2017;
    if (parsed.kingdom < 1 || parsed.kingdom > max) throw new Error(`Kingdom harus berada pada rentang 1–${max}.`);
  }
  if (slug === "bot-help") {
    const kingdom = Number(details.kingdom);
    const pack = String(details.packageCode || "");
    if (!Number.isInteger(kingdom) || kingdom < 1 || (pack === "full-features" && kingdom > 1950)) throw new Error("Kingdom tidak sesuai dengan paket Bot Help.");
    if (!String(details.target || "").trim()) throw new Error("Nama dalam game wajib diisi.");
    if (!String(details.screenshotPath || "").trim()) throw new Error("Screenshot klan wajib diunggah.");
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const slug = String(body.productSlug || "");
    const product = catalogProducts.find((p) => p.slug === slug && !p.comingSoon && p.checkoutType);
    if (!product) return NextResponse.json({ success: false, error: "Produk tidak tersedia." }, { status: 400 });
    const customer = body.customer || {};
    const name = String(customer.name || "").trim();
    const whatsapp = String(customer.whatsapp || "").trim();
    const email = String(customer.email || "").trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ success: false, error: "Format email tidak valid." }, { status: 400 });
    if (name.length < 2 || !/^62\d{8,13}$/.test(whatsapp)) return NextResponse.json({ success: false, error: "Nama atau nomor WhatsApp tidak valid. Gunakan format 62xxxxxxxxxx." }, { status: 400 });
    const details = (body.details || {}) as Record<string, unknown>;
    const db = adminDb();
    const { data: catalogItem, error: catalogError } = await db.from("product_catalog").select("is_active,is_coming_soon").eq("slug", slug).maybeSingle();
    if (catalogError) throw new Error("Katalog produk belum tersedia. Jalankan migration terlebih dahulu.");
    if (catalogItem && (!catalogItem.is_active || catalogItem.is_coming_soon)) throw new Error("Produk sedang tidak tersedia untuk dipesan.");
    validateTarget(slug, details);
    if (slug === "rss-manual") {
      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()).split(":").map(Number);
      const minutes = parts[0] * 60 + parts[1];
      if (minutes < 330 || minutes > 1320) throw new Error("RSS Manual hanya tersedia pukul 05.30–22.00 WIB.");
    }
    const subtotal = rupiah(getAmount(slug, details));
    const promoCode = String(body.promoCode || "").trim().toUpperCase();
    let discount = 0;
    let promoId: string | null = null;
    if (promoCode) {
      const { data: promo, error: promoError } = await db.from("promo_codes").select("id,discount_type,discount_value,is_active,starts_at,ends_at,max_uses,used_count,max_discount,min_purchase").eq("code", promoCode).maybeSingle();
      if (promoError || !promo || !promo.is_active) throw new Error("Kode promo tidak valid atau tidak aktif.");
      const now = Date.now();
      if ((promo.starts_at && new Date(promo.starts_at).getTime() > now) || (promo.ends_at && new Date(promo.ends_at).getTime() < now) || (promo.max_uses !== null && promo.used_count >= promo.max_uses)) throw new Error("Kode promo sudah tidak berlaku.");
      if (subtotal < Number(promo.min_purchase || 0)) throw new Error(`Minimal transaksi untuk promo ini Rp${Number(promo.min_purchase || 0).toLocaleString("id-ID")}.`);
      discount = promo.discount_type === "percent" ? Math.floor(subtotal * Number(promo.discount_value) / 100) : Math.min(subtotal, Number(promo.discount_value));
      if (promo.max_discount !== null && promo.max_discount !== undefined) discount = Math.min(discount, Number(promo.max_discount));
      promoId = promo.id;
    }
    const amount = Math.max(1, subtotal - discount);
    const { accountId, secretToken, baseUrl } = getBuatQrisConfig();
    const providerResponse = await fetch(baseUrl, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ action: "api_create_qris", account_id: accountId, secret_token: secretToken, amount: String(amount), description: `AJRASTORE ${product.name} - ${name}`, qris_method: "qris_two" }),
      cache: "no-store",
    });
    const provider = await providerResponse.json();
    if (!providerResponse.ok || !provider.success || !provider.data?.transaction_id) throw new Error(provider.message || provider.error || "Provider gagal membuat QRIS.");
    const { error } = await db.from("manual_orders").insert({
      product_slug: slug, product_name: product.name, category: product.category,
      customer_name: name, whatsapp, email: email || null, promo_code: promoCode || null,
      details, amount, discount_amount: discount, promo_id: promoId, transaction_id: String(provider.data.transaction_id),
      payment_status: "pending", work_status: "PENDING",
    });
    if (error) throw new Error(`Pesanan belum tersimpan: ${error.message}`);
    return NextResponse.json({ success: true, data: { transactionId: provider.data.transaction_id, qrImage: provider.data.qr_url || provider.data.qris_image || provider.data.qr_image || undefined, checkoutUrl: provider.data.payment_url || provider.data.checkout_url || undefined, amount, subtotal, discount } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Terjadi kesalahan server.";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
