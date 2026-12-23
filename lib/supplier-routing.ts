import type { SupabaseClient } from "@supabase/supabase-js";

export type OrderSupplier = "jualanrss" | "oldcat";

/** OldCat receives new orders when it is active and enough matching vouchers are in stock. */
export async function resolveNewOrderSupplier(db: SupabaseClient, productCodes: string[] = []): Promise<OrderSupplier> {
  const { data, error } = await db.schema("rss").from("supplier_settings")
    .select("supplier,is_active");
  if (error) throw new Error(`Gagal membaca pengaturan supplier: ${error.message}`);
  const active = new Map((data || []).map((row) => [String(row.supplier), Boolean(row.is_active)]));
  const oldcatActive = Boolean(active.get("oldcat"));
  if (oldcatActive && productCodes.length) {
    const requested = new Map<string, number>();
    for (const code of productCodes) requested.set(code, (requested.get(code) || 0) + 1);
    const { data: vouchers, error: voucherError } = await db.schema("rss").from("oldcat_vouchers")
      .select("product_code").eq("status", "unused").is("reserved_order_id", null).in("product_code", [...requested.keys()]);
    if (voucherError) throw new Error(`Gagal memeriksa voucher OldCat: ${voucherError.message}`);
    const available = new Map<string, number>();
    for (const voucher of vouchers || []) {
      const code = String(voucher.product_code);
      available.set(code, (available.get(code) || 0) + 1);
    }
    if ([...requested].every(([code, count]) => (available.get(code) || 0) >= count)) return "oldcat";
  }
  if (active.get("jualanrss")) return "jualanrss";
  if (oldcatActive) {
    if (productCodes.length) throw new Error("Voucher OldCat untuk paket pesanan belum tersedia. Tambahkan voucher yang sesuai atau aktifkan JualanRSS.");
    return "oldcat";
  }
  throw new Error("Semua supplier sedang nonaktif. Pesanan baru belum dapat diterima.");
}
