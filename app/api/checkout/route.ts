import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getSupabaseServer } from "@/lib/supabase-server";
import { getBuatQrisConfig } from "@/lib/buatqris-config";
import { submitPaidTransactionToJualanRss } from "@/lib/jualanrss";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  termsAccepted: z.literal(true),
  buyer: z.object({
    name: z.string().trim().min(2).max(80).optional(),
    whatsapp: z.string().trim().min(8).max(20).optional(),
  }).optional(),
  promo: z.string().trim().max(40).optional().default(""),
  paymentMethod: z.enum(["qris", "jrapay"]).default("qris"),
  screenshotPath: z.string().max(500).nullable().optional(),
  items: z
    .array(
      z.object({
        productCode: z.string().trim().min(1).max(80),
        screenshotPath: z.string().max(500).nullable().optional(),
        data: z.object({
          player: z.string().trim().min(1).max(100),
          guild: z.string().trim().min(1).max(30),
          kingdom: z.coerce
            .number()
            .int()
            .min(1)
            .max(2011)
            .refine((v) => v !== 2000, "KD 2000 tidak tersedia."),
          x: z.coerce.number().int().min(0).max(999),
          y: z.coerce.number().int().min(0).max(999),
        }),
      }),
    )
    .min(1)
    .max(20),
});

export async function POST(request: Request) {
  const db = getSupabaseAdmin();

  try {
    const { data: maintenanceRow, error: maintenanceError } = await db
      .schema("rss")
      .from("site_settings")
      .select("setting_value")
      .eq("setting_key", "maintenance_mode")
      .maybeSingle();

    if (maintenanceError)
      throw new Error(
        `Gagal memeriksa status toko: ${maintenanceError.message}`,
      );
    const maintenance = maintenanceRow?.setting_value as {
      enabled?: boolean;
      title?: string;
      message?: string;
    } | null;
    if (maintenance?.enabled) {
      return NextResponse.json(
        {
          error:
            maintenance.message ||
            "AJRAGAMING sedang dalam pemeliharaan. Silakan coba lagi nanti.",
          maintenance: true,
        },
        { status: 503 },
      );
    }

    const parsed = schema.safeParse(await request.json());

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Data checkout tidak valid.",
          details: parsed.error.flatten(),
        },
        { status: 400 },
      );
    }

    const { items, screenshotPath } = parsed.data;
    const authClient = await getSupabaseServer();
    const { data: authData } = await authClient.auth.getUser();
    const memberId = authData.user?.id ?? null;
    if (!memberId) return NextResponse.json({ error: "Login member wajib dilakukan sebelum checkout." }, { status: 401 });
    const { data: memberProfile, error: memberProfileError } = await db.schema("rss").from("member_profiles").select("display_name,whatsapp").eq("user_id", memberId).maybeSingle();
    if (memberProfileError) throw memberProfileError;
    const rawPhone = String(memberProfile?.whatsapp || parsed.data.buyer?.whatsapp || "").replace(/\D/g, "");
    const normalizedPhone = rawPhone.startsWith("0") ? `62${rawPhone.slice(1)}` : rawPhone.startsWith("8") ? `62${rawPhone}` : rawPhone;
    const buyer = { name: String(memberProfile?.display_name || parsed.data.buyer?.name || ""), whatsapp: normalizedPhone };
    if (buyer.name.trim().length < 2 || !/^62\d{8,13}$/.test(buyer.whatsapp)) return NextResponse.json({ error: "Lengkapi nama dan nomor WhatsApp pada profil member sebelum checkout." }, { status: 400 });
    const promoCode = parsed.data.promo.trim().toUpperCase();

    // 1. Ambil produk dari database.
    const codes = [...new Set(items.map((item) => item.productCode))];

    const { data: products, error: productError } = await db
      .schema("rss")
      .from("products")
      .select("code,name,price,price_kd_1,price_kd_2,price_kd_3,is_active")
      .in("code", codes);

    if (productError) {
      throw new Error(`Gagal membaca produk: ${productError.message}`);
    }

    const productMap = new Map(
      (products || []).map((product) => [String(product.code), product]),
    );

    const priced = items.map((item) => {
      const product = productMap.get(item.productCode);

      if (!product || !product.is_active) {
        throw new Error(`Paket ${item.productCode} tidak tersedia.`);
      }

      const kd = Number(item.data.kingdom);
      const tier =
        kd <= 1959 ? 1 : kd <= 1999 ? 2 : kd >= 2001 && kd <= 2011 ? 3 : 0;
      if (!tier) throw new Error(`KD ${kd} tidak tersedia.`);
      const price = Number(product[`price_kd_${tier}`] ?? product.price);

      if (!Number.isSafeInteger(price) || price < 0) {
        throw new Error(`Harga produk ${item.productCode} tidak valid.`);
      }

      return {
        ...item,
        product,
        price,
      };
    });

    // 2. Hitung subtotal.
    const subtotal = priced.reduce((sum, item) => sum + item.price, 0);

    const { data: memberDiscountSetting } = await db.schema("rss").from("site_settings").select("setting_value").eq("setting_key", "member_discount_percent").maybeSingle();
    const memberDiscountPercent = Number(memberDiscountSetting?.setting_value ?? 10);
    const memberDiscount = memberId ? Math.round(subtotal * memberDiscountPercent / 100) : 0;
    let discount = memberDiscount;
    let normalizedPromo: string | null = null;
    let promoId: string | null = null;

    // 3. Validasi kode promo.
    if (promoCode) {
      const { data: promo, error: promoError } = await db
        .schema("rss")
        .from("promo_codes")
        .select("*")
        .eq("code", promoCode)
        .maybeSingle();

      if (promoError) {
        throw new Error(`Gagal memeriksa promo: ${promoError.message}`);
      }

      if (!promo || !promo.is_active) {
        throw new Error("Kode promo tidak valid atau tidak aktif.");
      }
      if (Array.isArray(promo.product_slugs) && promo.product_slugs.length && priced.some((item) => !promo.product_slugs.includes(String(item.productCode)))) throw new Error("Kode promo tidak berlaku untuk salah satu produk di keranjang.");

      const now = Date.now();

      if (promo.starts_at && now < new Date(promo.starts_at).getTime()) {
        throw new Error("Kode promo belum mulai berlaku.");
      }

      if (promo.ends_at && now > new Date(promo.ends_at).getTime()) {
        throw new Error("Masa berlaku kode promo sudah berakhir.");
      }

      if (
        promo.usage_limit !== null &&
        Number(promo.usage_count) >= Number(promo.usage_limit)
      ) {
        throw new Error("Kuota kode promo sudah habis.");
      }

      if (subtotal < Number(promo.min_purchase || 0)) {
        throw new Error(
          `Minimal transaksi untuk promo ini Rp${Number(
            promo.min_purchase,
          ).toLocaleString("id-ID")}.`,
        );
      }

      let promoDiscount =
        promo.discount_type === "percent"
          ? Math.round((subtotal * Number(promo.discount_value)) / 100)
          : Number(promo.discount_value);
      if (promo.max_discount !== null)
        promoDiscount = Math.min(promoDiscount, Number(promo.max_discount));
      discount = Math.min(subtotal, Math.max(0, discount + promoDiscount));

      normalizedPromo = promoCode;
      promoId = promo.id;
    }

    // 4. Hitung pajak dan total.
    const tax = Math.round(subtotal * 0.02);
    const total = subtotal - discount + tax;

    if (!Number.isSafeInteger(total) || total <= 0) {
      throw new Error("Total pembayaran tidak valid.");
    }

    // 5. Validasi metode pembayaran. QRIS memerlukan konfigurasi provider;
    // JraPay hanya tersedia untuk member yang sudah login.
    const paymentMethod = parsed.data.paymentMethod;
    if (paymentMethod === "jrapay" && !memberId) {
      return NextResponse.json(
        { error: "Login sebagai member untuk menggunakan JraPay." },
        { status: 401 },
      );
    }
    const qrisConfig = paymentMethod === "qris" ? getBuatQrisConfig() : null;
    const accountId = qrisConfig?.accountId;
    const secretToken = qrisConfig?.secretToken;

    // 6. Buat nomor pesanan.
    const orderNumber =
      `AJR-${Date.now().toString(36).toUpperCase()}-` +
      crypto.randomUUID().slice(0, 5).toUpperCase();

    // 7. Simpan pelanggan.
    const { data: customer, error: customerError } = await db
      .schema("rss")
      .from("customers")
      .insert({
        name: buyer.name,
        whatsapp: buyer.whatsapp,
      })
      .select("id")
      .single();

    if (customerError) throw customerError;

    // 8. Simpan transaksi.
    const { data: transaction, error: transactionError } = await db
      .schema("rss")
      .from("transactions")
      .insert({
        order_number: orderNumber,
        customer_id: customer.id,
        subtotal,
        discount,
        tax,
        total,
        payment_status: "waiting_payment",
        promo_code: normalizedPromo,
        member_id: memberId,
        transaction_type: "order",
        payment_method: paymentMethod,
      })
      .select("id,order_number")
      .single();

    if (transactionError) throw transactionError;

    // 9. Simpan setiap pesanan dengan screenshot masing-masing.
    const orderRows = priced.map((item) => ({
      transaction_id: transaction.id,
      product_code: item.product.code,
      player_name: item.data.player,
      guild: item.data.guild,
      kingdom: item.data.kingdom,
      x: item.data.x,
      y: item.data.y,
      screenshot_path: item.screenshotPath || screenshotPath || null,
      terms_agreed: true,
      terms_agreed_at: new Date().toISOString(),
      delivery_status: "waiting_payment",
    }));

    const { error: orderError } = await db
      .schema("rss")
      .from("orders")
      .insert(orderRows);

    if (orderError) throw orderError;

    // WhatsApp is an optional notification channel; a queue failure must not block checkout.
    const { data: createdOrders } = await db
      .schema("rss")
      .from("orders")
      .select("id,player_name,product_code")
      .eq("transaction_id", transaction.id);

    // 10. JraPay: saldo dipotong secara atomik oleh RPC database. RPC yang sama
    // mengonfirmasi transaksi dan membuat supplier_jobs seperti alur QRIS.
    if (paymentMethod === "jrapay") {
      const { data: walletResult, error: walletError } = await db
        .schema("rss")
        .rpc("pay_order_with_jrapay", {
          p_user_id: memberId,
          p_transaction_id: transaction.id,
        });
      if (walletError) {
        await db
          .schema("rss")
          .from("transactions")
          .update({ payment_status: "failed" })
          .eq("id", transaction.id)
          .eq("payment_status", "waiting_payment");
        await db
          .schema("rss")
          .from("orders")
          .update({
            delivery_status: "cancelled",
            supplier_status: "CANCELLED",
          })
          .eq("transaction_id", transaction.id);
        throw new Error(
          `Pembayaran JraPay gagal diproses: ${walletError.message}`,
        );
      }
      if (!walletResult?.success) {
        await db
          .schema("rss")
          .from("whatsapp_event_outbox")
          .update({
            state: "FAILED",
            last_error: "Pembayaran JraPay tidak berhasil.",
          })
          .eq("event_type", "order_created")
          .in(
            "order_id",
            (createdOrders || []).map((order) => order.id),
          );
        await db
          .schema("rss")
          .from("transactions")
          .update({ payment_status: "failed" })
          .eq("id", transaction.id)
          .eq("payment_status", "waiting_payment");
        await db
          .schema("rss")
          .from("orders")
          .update({
            delivery_status: "cancelled",
            supplier_status: "CANCELLED",
          })
          .eq("transaction_id", transaction.id);
        if (walletResult?.reason === "INSUFFICIENT_BALANCE") {
          return NextResponse.json(
            {
              error: `Saldo JraPay tidak cukup. Saldo: Rp${Number(walletResult.balance || 0).toLocaleString("id-ID")}, dibutuhkan: Rp${total.toLocaleString("id-ID")}.`,
              balance: Number(walletResult.balance || 0),
              required: total,
            },
            { status: 409 },
          );
        }
        throw new Error(
          `Pembayaran JraPay ditolak: ${walletResult?.reason || "UNKNOWN"}`,
        );
      }

      // Wallet debit and payment confirmation are atomic. Supplier submission
      // happens only after the RPC reports a successful paid transaction.
      const supplierResults = await submitPaidTransactionToJualanRss(db, transaction.id);
      console.log("JraPay JualanRSS submission", { transactionId: transaction.id, supplierResults });
      const { data: paidOrders } = await db
        .schema("rss")
        .from("orders")
        .select("id,player_name,product_code")
        .eq("transaction_id", transaction.id);
      if (paidOrders?.length) {
        const { error: paidNoticeError } = await db
          .schema("rss")
          .from("whatsapp_event_outbox")
          .upsert(
            paidOrders.map((order) => ({
              order_id: order.id,
              event_type: "payment_confirmed",
              recipient: buyer.whatsapp,
              message: `✅ *AJRAGAMING — PEMBAYARAN BERHASIL*\n\nHalo ${buyer.name}! Pembayaran JraPay kamu sudah berhasil.\n\n━━━━━━━━━━━━━━━━━━\n🧾 Order: *${orderNumber}*\n🎮 Player: ${order.player_name}\n📦 Paket: ${order.product_code}\n💰 Dibayar: *Rp ${total.toLocaleString("id-ID")}*\n💳 Metode: *JraPay*\n📌 Status: *LUNAS*\n━━━━━━━━━━━━━━━━━━\n\n⚡ Pesanan sudah masuk antrean pengiriman. Mohon tunggu proses selanjutnya.\n\n💙 Terima kasih telah mempercayai AJRAGAMING!`,
              state: "PENDING",
            })),
            { onConflict: "order_id,event_type", ignoreDuplicates: true },
          );
        if (paidNoticeError)
          console.error(
            "JraPay payment notification queue failed",
            paidNoticeError.message,
          );
      }
      if (promoId) {
        const { data: currentPromo } = await db
          .schema("rss")
          .from("promo_codes")
          .select("usage_count")
          .eq("id", promoId)
          .single();
        if (currentPromo)
          await db
            .schema("rss")
            .from("promo_codes")
            .update({ usage_count: Number(currentPromo.usage_count || 0) + 1 })
            .eq("id", promoId);
      }
      return NextResponse.json({
        ok: true,
        orderNumber: transaction.order_number,
        transactionId: transaction.id,
        subtotal,
        tax,
        discount,
        total,
        promoCode: normalizedPromo,
        memberDiscount,
        paymentStatus: "paid",
        paymentReady: true,
        paymentMethod: "jrapay",
        balance: Number(walletResult.balance || 0),
        message:
          "Pembayaran JraPay berhasil. Pesanan masuk antrean pengiriman.",
      });
    }

    // 11. Buat QRIS hanya setelah total final hasil diskon dihitung.
    const form = new URLSearchParams({
      action: "api_create_qris",
      account_id: accountId!,
      secret_token: secretToken!,
      amount: String(total),
      description: `AJRAGAMING ${transaction.order_number}`,
      fee_by: "user",
      app_name: "AJRAGAMING",
      app_version: "1.0.0",
    });

    const response = await fetch(
      qrisConfig?.baseUrl || "https://api.buatqris.site",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: form.toString(),
        cache: "no-store",
      },
    );

    const result = await response.json();

    if (!response.ok || !result.success || !result.data?.transaction_id) {
      await db
        .schema("rss")
        .from("transactions")
        .update({ payment_status: "failed" })
        .eq("id", transaction.id);

      return NextResponse.json(
        {
          error: result.message || "Gagal membuat QRIS.",
          orderNumber: transaction.order_number,
        },
        { status: 502 },
      );
    }

    const q = result.data;

    // 12. Simpan informasi pembayaran.
    const { error: updateError } = await db
      .schema("rss")
      .from("transactions")
      .update({
        payment_reference: String(q.transaction_id),
        payment_url: q.payment_url || q.qr_url || null,
        payment_expires_at: q.expired_at || null,
        payment_provider_total: Number(q.total_amount),
      })
      .eq("id", transaction.id);

    if (updateError) throw updateError;

    // Notifikasi order-created dikirim setelah QRIS benar-benar berhasil dibuat.
    if (createdOrders?.length) {
      const { error: notificationError } = await db
        .schema("rss")
        .from("whatsapp_event_outbox")
        .upsert(
          createdOrders.map((order) => ({
            order_id: order.id,
            event_type: "order_created",
            recipient: buyer.whatsapp,
            message: `🧊 *AJRAGAMING — PESANAN DIBUAT*\n\nHalo ${buyer.name}! 👋\nPesanan kamu berhasil kami catat.\n\n━━━━━━━━━━━━━━━━━━\n📦 *DETAIL PESANAN*\n━━━━━━━━━━━━━━━━━━\n🧾 Order: *${orderNumber}*\n🎮 Player: ${order.player_name}\n📦 Paket: ${order.product_code}\n\n🧾 Subtotal: Rp ${subtotal.toLocaleString("id-ID")}\n🏷️ Diskon: -Rp ${discount.toLocaleString("id-ID")}\n🧮 Pajak: Rp ${tax.toLocaleString("id-ID")}\n💰 Total: *Rp ${total.toLocaleString("id-ID")}*\n💳 Metode: *QRIS*\n📌 Status: *Menunggu pembayaran*\n\nSilakan selesaikan pembayaran QRIS untuk memulai pengiriman.\n\n💙 Terima kasih telah memilih AJRAGAMING!`,
            state: "PENDING",
          })),
          { onConflict: "order_id,event_type", ignoreDuplicates: true },
        );
      if (notificationError)
        console.error(
          "Order notification queue failed",
          notificationError.message,
        );
    }

    // 13. Tambahkan penggunaan promo.
    // Catatan: penghitungan ini belum atomik terhadap checkout bersamaan.
    if (promoId) {
      const { data: currentPromo, error: currentError } = await db
        .schema("rss")
        .from("promo_codes")
        .select("usage_count")
        .eq("id", promoId)
        .single();

      if (currentError) throw currentError;

      const { error: usageError } = await db
        .schema("rss")
        .from("promo_codes")
        .update({
          usage_count: Number(currentPromo.usage_count || 0) + 1,
        })
        .eq("id", promoId);

      if (usageError) throw usageError;
    }

    // 14. Kirim hasil ke frontend.
    return NextResponse.json({
      ok: true,
      orderNumber: transaction.order_number,
      transactionId: transaction.id,
      subtotal,
      tax,
      discount,
      total,
      promoCode: normalizedPromo,
      memberDiscount,
      paymentStatus: "waiting_payment",
      paymentMethod: "qris",
      paymentReady: true,
      payment: {
        providerTransactionId: String(q.transaction_id),
        amount: Number(q.amount),
        totalAmount: Number(q.total_amount),
        adminFee: Number(q.admin_fee || 0),
        qrImage: q.qr_url || q.qris_image || null,
        paymentUrl: q.payment_url || null,
        expiresAt: q.expired_at || null,
      },
      message: "QRIS berhasil dibuat.",
    });
  } catch (error) {
    console.error("AJRAGAMING CHECKOUT ERROR:", error);

    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Checkout gagal.",
      },
      { status: 500 },
    );
  }
}
