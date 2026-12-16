import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { queueWhatsAppNotification } from "@/lib/whatsapp";
import { getKipayTransaction, isKipayTransactionId, mapKipayStatus } from "@/lib/kipay";
import { getBuatQrisConfig } from "@/lib/buatqris-config";

export async function POST(request: Request) {
  try {
    const { transactionId: raw } = await request.json();
    const transactionId = String(raw || "").trim();
    if (!transactionId) return NextResponse.json({ success: false, error: "Transaction ID wajib diisi." }, { status: 400 });
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) throw new Error("Konfigurasi server Supabase belum lengkap.");
    const db = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: order, error: findError } = await db.from("manual_orders").select("id,payment_status,work_status,promo_id,customer_name,whatsapp,product_name,amount,payment_provider_total,details,created_at").eq("transaction_id", transactionId).maybeSingle();
    if (findError || !order) throw new Error("Pesanan transaksi tidak ditemukan.");
    if (order.payment_status === "paid") return NextResponse.json({ success: true, data: { status: "paid", workStatus: order.work_status } });
    let provider: { success?: boolean; data?: Record<string, unknown>; message?: string; error?: string };
    if (isKipayTransactionId(transactionId) && order.payment_provider_total !== null && order.payment_provider_total !== undefined) {
      const kipay = await getKipayTransaction(transactionId);
      provider = { success: true, data: { status: mapKipayStatus(kipay.status), total_amount: kipay.amount, paid_at: kipay.matched_at } };
    } else {
      // Transitional fallback for manual orders created before the KiPay cutover.
      const { accountId, secretToken, baseUrl } = getBuatQrisConfig();
      const providerResponse = await fetch(baseUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ action: "api_check_status", account_id: accountId, secret_token: secretToken, transaction_id: transactionId }), cache: "no-store" });
      provider = await providerResponse.json();
      if (!providerResponse.ok) throw new Error(provider.message || "Gagal memeriksa status pembayaran.");
    }
    if (!provider.success) throw new Error(provider.message || provider.error || "Gagal memeriksa status pembayaran.");
    const rawStatus = String(provider.data?.status || "pending").toLowerCase();
    const paid = ["success", "paid", "settlement", "completed"].includes(rawStatus);
    const expired = ["expired", "cancelled", "canceled"].includes(rawStatus);
    if (paid && isKipayTransactionId(transactionId) && order.payment_provider_total !== null && order.payment_provider_total !== undefined && Number(provider.data?.total_amount) !== Number(order.payment_provider_total)) {
      throw new Error("Nominal pembayaran KiPay tidak cocok dengan pesanan.");
    }
    const paymentStatus = paid ? "paid" : expired ? "expired" : "pending";
    if (paymentStatus !== order.payment_status) {
      const { data: updated, error: updateError } = await db.from("manual_orders").update({ payment_status: paymentStatus, paid_at: paid ? new Date().toISOString() : null }).eq("id", order.id).eq("payment_status", "pending").select("id");
      if (updateError) throw new Error(`Status pembayaran belum tersimpan: ${updateError.message}`);
      if (paid && updated?.length) {
        if (order.promo_id) {
          const { data: promoRow } = await db.schema("rss").from("promo_codes").select("usage_count").eq("id", order.promo_id).maybeSingle();
          if (promoRow) await db.schema("rss").from("promo_codes").update({ usage_count: Number(promoRow.usage_count || 0) + 1 }).eq("id", order.promo_id);
        }
        const adminPhone = process.env.AJRA_ADMIN_WHATSAPP || "6285885385659";
        const amount = new Intl.NumberFormat("id-ID").format(Number(order.amount));
        await Promise.allSettled([
          queueWhatsAppNotification({
            orderId: order.id,
            eventKey: "payment-paid-customer",
            recipient: order.whatsapp,
            message: `Pembayaran berhasil! Pesanan ${order.product_name} Anda sudah masuk ke dalam antrean dan akan diproses sesegera mungkin. Mohon ditunggu.`,
          }),
          queueWhatsAppNotification({
            orderId: order.id,
            eventKey: "payment-paid-admin",
            recipient: adminPhone,
            message: (() => {
              const d = (order.details || {}) as Record<string, unknown>;
              const target = String(d.target || (Array.isArray(d.targets) ? (d.targets as {raw?:string}[]).map(x => x.raw || "").filter(Boolean).join("\n") : "") || "");
              const packageCode = String(d.packageCode || "");
              const heads = d.heads ? String(d.heads) : "";
              const kills = d.kills ? `${Number(d.kills) / 1000}B Kills` : "";
              const kingdom = d.kingdom ? `Kingdom: ${String(d.kingdom)}` : "";
              const castle = target ? `\nDetail Target:\n${target}` : "";
              const botWarFields = [
                ["Nickname Bot", d.botNickname], ["Nickname Admin", d.adminNickname], ["Waktu Relogin", d.reloginTime],
                ["Train Troops", d.trainTroops], ["Auto Heal", d.autoHeal], ["Monster Level", d.monsterLevel],
                ["Bot Code", d.botCode], ["Auto Shield", d.autoShield], ["Make Speeds for Heal", d.healSpeed],
                ["Make RSS from Bag", d.rssFromBag], ["Heal Sanctuary", d.sanctuaryHeal], ["Speed Troops Joining Rally", d.rallyTroopSpeed],
              ].filter((entry) => entry[1] !== undefined && entry[1] !== null && String(entry[1]).trim() !== "").map(([label, value]) => `${label}: ${String(value)}`);
              const plan = d.plan === "1-week" ? "1 Minggu" : d.plan === "1-month" ? "1 Bulan" : "";
              const extra = [packageCode ? `Paket: ${packageCode}` : "", heads ? `Jumlah: ${heads} Hero` : "", kills ? `Paket: ${kills}` : "", kingdom, plan ? `Durasi Bot War: ${plan}` : "", ...botWarFields].filter(Boolean).join("\n");
              return `PESANAN BARU AJRAGAMING\n\nID: ${order.id}\nPelanggan: ${order.customer_name}\nWhatsApp: ${order.whatsapp}\nProduk: ${order.product_name}\n${extra ? extra + "\n" : ""}Total: Rp${amount}${castle}\n\nPembayaran: LUNAS\nStatus Pengerjaan: PENDING\nWaktu: ${new Date(order.created_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}`;
            })(),
          }),
        ]);
      }
    }
    return NextResponse.json({ success: true, data: { status: paymentStatus, workStatus: paid ? "PENDING" : null } });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Terjadi kesalahan server." }, { status: 400 });
  }
}
