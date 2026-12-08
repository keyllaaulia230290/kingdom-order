import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { catalogProducts, parseTargetLine, rssManualPackages } from "@/lib/catalog";
import { getBuatQrisConfig } from "@/lib/buatqris-config";
import { getSupabaseServer } from "@/lib/supabase-server";
import { queueWhatsAppNotification } from "@/lib/whatsapp";

const adminDb = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Konfigurasi server Supabase belum lengkap.");
  return createClient(url, key, { auth: { persistSession: false } });
};
const rupiah = (n: number) => Math.round(n);

function getAmount(slug: string, details: Record<string, unknown>, prices = { botHelp: 250000, botWarWeek: 10000, botWarMonth: 30000 }) {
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
    if (details.packageCode !== "30-bot-help") throw new Error("Paket Bot Help tidak valid.");
    return prices.botHelp;
  }
  if (slug === "full-prison-manual") return 45000;
  if (slug === "bot-war") {
    const plan = String(details.plan || "");
    if (plan === "1-week") return prices.botWarWeek;
    if (plan === "1-month") return prices.botWarMonth;
    throw new Error("Paket Bot War tidak valid.");
  }
  if (slug === "gb-kills-manual") {
    const kills = Number(details.kills);
    if (kills === 1000) return 40000;
    if (kills === 10000) return 350000;
    throw new Error("Paket GB Kills hanya tersedia 1B atau 10B.");
  }
  throw new Error("Produk tidak mendukung checkout manual.");
}

function validateTarget(slug: string, details: Record<string, unknown>) {
  if (slug === "rss-manual") {
    const targets = Array.isArray(details.targets) ? details.targets as { raw?: string }[] : [];
    if (!targets.length || targets.length > 20) throw new Error("Jumlah lokasi harus 1 sampai 20.");
    for (const target of targets) { const parsed = parseTargetLine(String(target.raw || "")); if (!parsed) throw new Error("Format target RSS tidak valid."); if (!(parsed.kingdom >= 1 && parsed.kingdom <= 1959) && !(parsed.kingdom >= 1960 && parsed.kingdom <= 1999) && !(parsed.kingdom >= 2001 && parsed.kingdom <= 2011)) throw new Error("Kingdom RSS harus berada pada rentang 1–1959, 1960–1999, atau 2001–2011."); }
  }
  if (slug === "bot-war") {
    const required = ["botNickname", "adminNickname", "reloginTime", "monsterLevel", "botCode"];
    for (const key of required) if (!String(details[key] || "").trim()) throw new Error(`Kolom ${key} wajib diisi.`);
    if (String(details.botCode).length > 120) throw new Error("Kode bot terlalu panjang.");
  }
  if (slug === "full-prison-manual") {
    const parsed = parseTargetLine(String(details.target || ""));
    if (!parsed) throw new Error("Format target tidak valid. Gunakan [Guild]Nama K:Kingdom X:X Y:Y.");
    if (parsed.kingdom < 1 || parsed.kingdom > 2011 || parsed.kingdom === 2000) throw new Error("Kingdom tidak tersedia.");
  }
  if (slug === "gb-kills-manual" && ![1000, 10000].includes(Number(details.kills))) throw new Error("Paket GB Kills hanya tersedia 1B atau 10B.");
  if (slug === "bot-help") {
    const kingdom = Number(details.kingdom);
    if (!Number.isInteger(kingdom) || kingdom < 1 || kingdom > 2012) throw new Error("Kingdom tidak sesuai dengan paket Bot Help.");
    if (!String(details.target || "").trim()) throw new Error("Nama dalam game wajib diisi.");

  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const slug = String(body.productSlug || "");
    const product = catalogProducts.find((p) => p.slug === slug && !p.comingSoon && p.checkoutType);
    if (!product) return NextResponse.json({ success: false, error: "Produk tidak tersedia." }, { status: 400 });
    const auth = await getSupabaseServer();
    const { data: { user } } = await auth.auth.getUser();
    if (!user) return NextResponse.json({ success: false, error: "Login member wajib dilakukan sebelum checkout." }, { status: 401 });
    const memberId: string = user.id;
    const { data: profile, error: profileError } = await adminDb().schema("rss").from("member_profiles").select("display_name,whatsapp,email").eq("user_id", user.id).maybeSingle();
    if (profileError) throw profileError;
    const name = String(profile?.display_name || "").trim();
    const phone = String(profile?.whatsapp || "").replace(/\D/g, "");
    const whatsapp = phone.startsWith("0") ? `62${phone.slice(1)}` : phone.startsWith("8") ? `62${phone}` : phone;
    const email = String(profile?.email || user.email || "").trim();
    const paymentMethod = body.paymentMethod === "jrapay" ? "jrapay" : "qris";
    if (name.length < 2 || !/^62\d{8,13}$/.test(whatsapp)) return NextResponse.json({ success: false, error: "Lengkapi nama dan nomor WhatsApp di profil member." }, { status: 400 });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ success: false, error: "Format email tidak valid." }, { status: 400 });
    const details = (body.details || {}) as Record<string, unknown>;
    const db = adminDb();
    const { data: catalogItem, error: catalogError } = await db.from("product_catalog").select("is_active,is_coming_soon").eq("slug", slug).maybeSingle();
    if (catalogError) throw new Error("Katalog produk belum tersedia. Jalankan migration terlebih dahulu.");
    if (catalogItem && (!catalogItem.is_active || catalogItem.is_coming_soon)) throw new Error("Produk sedang tidak tersedia untuk dipesan.");
    const configuredPrices = { botHelp: 250000, botWarWeek: 10000, botWarMonth: 30000 };
    if (slug === "bot-help" || slug === "bot-war") {
      const keys = slug === "bot-help" ? ["bot_help_monthly_price"] : ["bot_war_price_week", "bot_war_price_month"];
      const { data: priceRows } = await db.schema("rss").from("site_settings").select("setting_key,setting_value").in("setting_key", keys);
      const priceMap = Object.fromEntries((priceRows || []).map((row) => [row.setting_key, Number(row.setting_value)]));
      if (slug === "bot-help") configuredPrices.botHelp = Number(priceMap.bot_help_monthly_price || 250000);
      else { configuredPrices.botWarWeek = Number(priceMap.bot_war_price_week || 10000); configuredPrices.botWarMonth = Number(priceMap.bot_war_price_month || 30000); }
    }
    if (slug === "bot-help") {
      const { data: maxSetting } = await db.schema("rss").from("site_settings").select("setting_value").eq("setting_key", "bot_help_max_kingdom").maybeSingle();
      const maxKingdom = Number(maxSetting?.setting_value ?? 2012);
      const kingdom = Number(details.kingdom);
      if (!Number.isInteger(kingdom) || kingdom < 1 || kingdom > maxKingdom) throw new Error(`Kingdom Bot Help harus berada pada rentang 1–${maxKingdom}.`);
    }
    validateTarget(slug, details);
    if (slug === "rss-manual") {
      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date()).split(":").map(Number);
      const minutes = parts[0] * 60 + parts[1];
      if (minutes < 330 || minutes > 1320) throw new Error("RSS Manual hanya tersedia pukul 05.30–22.00 WIB.");
    }
    const subtotal = rupiah(getAmount(slug, details, configuredPrices));
    const promoCode = String(body.promoCode || "").trim().toUpperCase();
    let discount = 0;
    let promoId: string | null = null;
    if (promoCode) {
      const { data: promo, error: promoError } = await db.schema("rss").from("promo_codes").select("id,discount_type,discount_value,is_active,starts_at,ends_at,usage_limit,usage_count,max_discount,min_purchase,product_slugs").eq("code", promoCode).maybeSingle();
      if (promoError || !promo || !promo.is_active) throw new Error("Kode promo tidak valid atau tidak aktif.");
      if (Array.isArray(promo.product_slugs) && promo.product_slugs.length && !promo.product_slugs.includes(slug)) throw new Error("Kode promo tidak berlaku untuk produk ini.");
      const now = Date.now();
      if ((promo.starts_at && new Date(promo.starts_at).getTime() > now) || (promo.ends_at && new Date(promo.ends_at).getTime() < now) || (promo.usage_limit !== null && Number(promo.usage_count) >= Number(promo.usage_limit))) throw new Error("Kode promo sudah tidak berlaku.");
      if (subtotal < Number(promo.min_purchase || 0)) throw new Error(`Minimal transaksi untuk promo ini Rp${Number(promo.min_purchase || 0).toLocaleString("id-ID")}.`);
      discount = promo.discount_type === "percent" ? Math.floor(subtotal * Number(promo.discount_value) / 100) : Math.min(subtotal, Number(promo.discount_value));
      if (promo.max_discount !== null && promo.max_discount !== undefined) discount = Math.min(discount, Number(promo.max_discount));
      promoId = promo.id;
    }
    const amount = Math.max(1, subtotal - discount);
    if (paymentMethod === "jrapay") {
      const orderKey = `JRA-${randomUUID().toUpperCase()}`;
      const { data: manualOrder, error: insertError } = await db.from("manual_orders").insert({
        product_slug: slug, product_name: product.name, category: product.category,
        customer_name: name, whatsapp, email: email || null, promo_code: promoCode || null,
        details, amount, discount_amount: discount, promo_id: promoId,
        transaction_id: orderKey, payment_status: "pending", work_status: "PENDING",
        member_id: memberId, payment_method: "jrapay",
      }).select("id").single();
      if (insertError || !manualOrder) throw new Error(insertError?.message || "Pesanan JraPay gagal dibuat.");
      const { data: paid, error: walletError } = await db.schema("rss").rpc("pay_manual_order_with_jrapay", { p_manual_order_id: manualOrder.id, p_user_id: memberId });
      if (walletError || !paid?.success) {
        await db.from("manual_orders").update({ payment_status: "failed" }).eq("id", manualOrder.id).eq("payment_status", "pending");
        if (paid?.reason === "INSUFFICIENT_BALANCE") return NextResponse.json({ success: false, error: `Saldo JraPay tidak cukup. Saldo: Rp${Number(paid.balance || 0).toLocaleString("id-ID")}, dibutuhkan: Rp${amount.toLocaleString("id-ID")}.`, balance: Number(paid.balance || 0), required: amount }, { status: 409 });
        throw new Error(walletError?.message || `Pembayaran JraPay gagal: ${paid?.reason || "UNKNOWN"}`);
      }
      if (promoId) {
        const { data: promoRow } = await db.schema("rss").from("promo_codes").select("usage_count").eq("id", promoId).maybeSingle();
        if (promoRow) await db.schema("rss").from("promo_codes").update({ usage_count: Number(promoRow.usage_count || 0) + 1 }).eq("id", promoId);
      }
      const adminPhone = process.env.AJRA_ADMIN_WHATSAPP;
      const notificationTasks = [queueWhatsAppNotification({ orderId: manualOrder.id, eventKey: "payment-paid-customer", recipient: whatsapp, message: `Pembayaran JraPay berhasil. Pesanan ${product.name} kamu sudah diterima dan menunggu proses admin.` })];
      if (adminPhone) notificationTasks.push(queueWhatsAppNotification({ orderId: manualOrder.id, eventKey: "payment-paid-admin", recipient: adminPhone, message: `Pesanan baru AJRAGAMING\nID: ${manualOrder.id}\nPelanggan: ${name}\nWhatsApp: ${whatsapp}\nProduk: ${product.name}\nTotal: Rp${amount.toLocaleString("id-ID")}\nMetode: JraPay\nDetail: ${JSON.stringify(details)}` }));
      await Promise.allSettled(notificationTasks);
      return NextResponse.json({ success: true, data: { transactionId: orderKey, paymentMethod: "jrapay", status: "paid", amount, balance: Number(paid.balance || 0) } });
    }
    const { accountId, secretToken, baseUrl } = getBuatQrisConfig();
    const providerResponse = await fetch(baseUrl, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ action: "api_create_qris", account_id: accountId, secret_token: secretToken, amount: String(amount), description: `AJRAGAMING ${product.name} - ${name}`, qris_method: "qris_two" }),
      cache: "no-store",
    });
    const provider = await providerResponse.json();
    if (!providerResponse.ok || !provider.success || !provider.data?.transaction_id) throw new Error(provider.message || provider.error || "Provider gagal membuat QRIS.");
    const { error } = await db.from("manual_orders").insert({
      product_slug: slug, product_name: product.name, category: product.category,
      customer_name: name, whatsapp, email: email || null, promo_code: promoCode || null,
      details, amount, discount_amount: discount, promo_id: promoId, transaction_id: String(provider.data.transaction_id),
      payment_status: "pending", work_status: "PENDING", payment_method: "qris", member_id: null,
    });
    if (error) throw new Error(`Pesanan belum tersimpan: ${error.message}`);
    return NextResponse.json({ success: true, data: { transactionId: provider.data.transaction_id, qrImage: provider.data.qr_url || provider.data.qris_image || provider.data.qr_image || undefined, checkoutUrl: provider.data.payment_url || provider.data.checkout_url || undefined, amount, subtotal, discount } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Terjadi kesalahan server.";
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
