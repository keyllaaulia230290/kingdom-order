import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAdminSession } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isServicePriceOrder } from "@/lib/rss-rules.mjs";

export const dynamic = "force-dynamic";
const supplierSchema = z.enum(["jualanrss", "oldcat", "winkyshop"]);
const serviceSchema = z.enum(["fast", "slow"]);
const productSchema = z.object({ id: z.string().uuid().optional(), service_code: serviceSchema, code: z.string().trim().min(1).max(80), name: z.string().trim().min(1).max(120), description: z.string().max(2000).optional().default(""), price: z.number().int().positive(), is_active: z.boolean().default(true), sort_order: z.number().int().default(0) });

function denied() { return NextResponse.json({ error: "Akses admin ditolak." }, { status: 401 }); }

export async function GET(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const url = new URL(request.url);
    const search = (url.searchParams.get("search") || "").trim();
    const status = url.searchParams.get("status") || "all";
    const productCode = url.searchParams.get("product") || "";
    const db = getSupabaseAdmin();
    const [settings, products, oldcatWorker, winkyWorker, legacyWorkers, winkyLogs, oldcatLogs, legacyLogs, oldcatStock, winkyStock, oldcatVouchersQuery, winkyVouchersQuery, orders] = await Promise.all([
      db.schema("rss").from("supplier_settings").select("supplier,is_active,maintenance_mode,updated_at").order("supplier"),
      db.schema("rss").from("service_products").select("*").order("service_code").order("sort_order").order("created_at"),
      db.schema("rss").from("oldcat_worker_status").select("instance_id,is_running,chromium_status,current_order_id,last_seen_at,updated_at").eq("id", 1).maybeSingle(),
      db.schema("rss").from("winkyshop_worker_status").select("instance_id,is_running,chromium_status,current_order_id,last_seen_at,updated_at").eq("id", 1).maybeSingle(),
      db.schema("rss").from("worker_heartbeats").select("worker_id,status,current_order_id,last_seen_at,metadata").order("last_seen_at", { ascending: false }).limit(20),
      db.schema("rss").from("winkyshop_worker_logs").select("id,created_at,level,message,order_id,confirmation").order("created_at", { ascending: false }).limit(100),
      db.schema("rss").from("oldcat_worker_logs").select("id,created_at,level,message,order_id,supplier_order_code").order("created_at", { ascending: false }).limit(100),
      db.schema("rss").from("supplier_logs").select("id,created_at,event_type,order_id").order("created_at", { ascending: false }).limit(100),
      db.schema("rss").from("oldcat_vouchers").select("id", { count: "exact", head: true }).eq("status", "unused").is("reserved_order_id", null).is("deleted_at", null),
      db.schema("rss").from("winkyshop_vouchers").select("id", { count: "exact", head: true }).eq("status", "unused").is("reserved_order_id", null).is("deleted_at", null),
      db.schema("rss").from("oldcat_vouchers").select("id,code,product_code,status,reserved_order_id,used_order_id,created_at,used_at,deleted_at").order("created_at", { ascending: false }).limit(1000),
      db.schema("rss").from("winkyshop_vouchers").select("id,code,product_code,status,reserved_order_id,used_order_id,created_at,used_at,deleted_at").order("created_at", { ascending: false }).limit(1000),
      db.schema("rss").from("orders").select("id,supplier,delivery_status,supplier_error,created_at").in("supplier", ["jualanrss", "oldcat", "winkyshop"]).order("created_at", { ascending: false }).limit(5000),
    ]);
    for (const result of [settings, products, oldcatWorker, winkyWorker, legacyWorkers, winkyLogs, oldcatLogs, legacyLogs, oldcatStock, winkyStock, oldcatVouchersQuery, winkyVouchersQuery, orders]) if (result.error) throw result.error;
    const mapVouchers = (rows: Array<Record<string, unknown>>, supplier: "oldcat" | "winkyshop"): Array<Record<string, unknown> & { supplier: "oldcat" | "winkyshop" }> => rows
      .filter((row) => !row.deleted_at)
      .filter((row) => !productCode || row.product_code === productCode)
      .filter((row) => status === "all" || row.status === status)
      .filter((row) => !search || `${row.code} ${row.product_code} ${row.id}`.toLowerCase().includes(search.toLowerCase()))
      .map((row) => ({ ...row, supplier }));
    const voucherData = [...mapVouchers(oldcatVouchersQuery.data || [], "oldcat"), ...mapVouchers(winkyVouchersQuery.data || [], "winkyshop")]
      .sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
    const isOnline = (worker: { is_running?: boolean; last_seen_at?: string | null } | null) => Boolean(worker?.is_running && worker.last_seen_at && Date.now() - Date.parse(worker.last_seen_at) < 45000);
    const counts = (supplier: string) => {
      const rows = orders.data || [];
      return { processing: rows.filter((row) => row.supplier === supplier && ["processing", "queued"].includes(String(row.delivery_status))).length,
        successful: rows.filter((row) => row.supplier === supplier && row.delivery_status === "submitted").length,
        manualReview: rows.filter((row) => row.supplier === supplier && row.delivery_status === "manual_review").length };
    };
    const workerData = (worker: typeof oldcatWorker.data) => ({ online: isOnline(worker), running: Boolean(worker?.is_running), chromium_status: isOnline(worker) ? worker?.chromium_status || "stopped" : "stopped", last_seen_at: worker?.last_seen_at || null, current_order_id: isOnline(worker) ? worker?.current_order_id || null : null });
    const workerLogs = [
      ...(winkyLogs.data || []).map((row) => ({ ...row, supplier: "winkyshop" })),
      ...(oldcatLogs.data || []).map((row) => ({ ...row, supplier: "oldcat" })),
      ...(legacyLogs.data || []).filter((row) => String(row.event_type).toLowerCase().includes("jualanrss")).map((row) => ({
        id: row.id, created_at: row.created_at, order_id: row.order_id, supplier: "jualanrss",
        level: String(row.event_type).includes("failed") ? "ERROR" : "INFO", message: String(row.event_type),
      })),
    ].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 150);
    const legacy = (legacyWorkers.data || []).find((row) => String(row.worker_id).startsWith("ajr-gaming-supplier-")) || null;
    const legacyStatus = legacy ? { online: legacy.status !== "offline" && Date.now() - Date.parse(legacy.last_seen_at) < 45000,
      running: legacy.status !== "offline", chromium_status: String(legacy.status || "unknown"), last_seen_at: legacy.last_seen_at || null,
      current_order_id: legacy.current_order_id || null } : null;
    return NextResponse.json({ success: true, suppliers: settings.data || [], products: products.data || [], vouchers: voucherData,
      workers: { oldcat: workerData(oldcatWorker.data), winkyshop: workerData(winkyWorker.data), jualanrss: legacyStatus }, logs: workerLogs,
      voucherStock: { oldcat: oldcatStock.count || 0, winkyshop: winkyStock.count || 0 },
      counts: { oldcat: counts("oldcat"), winkyshop: counts("winkyshop"), jualanrss: counts("jualanrss") } }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("RSS supplier admin load failed", error);
    return NextResponse.json({ error: "Data supplier belum dapat dimuat." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const body = await request.json() as Record<string, unknown>;
    const db = getSupabaseAdmin();
    if (body.action === "supplier") {
      const supplier = supplierSchema.safeParse(body.supplier);
      if (!supplier.success) return NextResponse.json({ error: "Supplier tidak valid." }, { status: 400 });
      const patch: Record<string, unknown> = { supplier: supplier.data, updated_at: new Date().toISOString() };
      if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
      if (typeof body.maintenance_mode === "boolean") patch.maintenance_mode = body.maintenance_mode;
      const { error } = await db.schema("rss").from("supplier_settings").upsert(patch, { onConflict: "supplier" });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }
    if (body.action === "product") {
      const parsed = productSchema.safeParse(body.product);
      if (!parsed.success) return NextResponse.json({ error: "Data produk tidak valid." }, { status: 400 });
      const { id, ...values } = parsed.data;
      const otherService = values.service_code === "fast" ? "slow" : "fast";
      const { data: paired, error: pairedError } = await db.schema("rss").from("service_products").select("price")
        .eq("service_code", otherService).eq("code", values.code).maybeSingle();
      if (pairedError) throw pairedError;
      if (paired && !isServicePriceOrder(values.service_code, values.price, Number(paired.price))) {
        return NextResponse.json({ error: "RSS FAST harus lebih mahal daripada RSS SLOW untuk kode paket yang sama." }, { status: 400 });
      }
      if (id) {
        const { data: existing, error: existingError } = await db.schema("rss").from("service_products").select("id,service_code,code").eq("id", id).maybeSingle();
        if (existingError) throw existingError;
        if (!existing) return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 404 });
        if (existing.code !== values.code || existing.service_code !== values.service_code) {
          const { count, error } = await db.schema("rss").from("orders").select("id", { count: "exact", head: true }).eq("product_code", existing.code).eq("service_code", existing.service_code);
          if (error) throw error;
          if (count) return NextResponse.json({ error: "Kode layanan tidak dapat diubah karena sudah tersimpan pada riwayat transaksi." }, { status: 409 });
        }
        const { error } = await db.schema("rss").from("service_products").update({ ...values, updated_at: new Date().toISOString() }).eq("id", id);
        if (error?.code === "23505") return NextResponse.json({ error: "Kode paket sudah dipakai pada layanan ini." }, { status: 409 });
        if (error) throw error;
      } else {
        const { error } = await db.schema("rss").from("service_products").insert(values);
        if (error?.code === "23505") return NextResponse.json({ error: "Kode paket sudah dipakai pada layanan ini." }, { status: 409 });
        if (error) throw error;
      }
      return NextResponse.json({ success: true });
    }
    if (body.action === "voucher") {
      const supplier = z.enum(["oldcat", "winkyshop"]).safeParse(body.supplier);
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const packageCode = typeof body.product_code === "string" ? body.product_code.trim() : "";
      if (!supplier.success || !code || code.length > 100 || !packageCode || packageCode.length > 80) return NextResponse.json({ error: "Isi supplier, kode voucher, dan kode paket dengan benar." }, { status: 400 });
      const serviceCode = supplier.data === "winkyshop" ? "fast" : "slow";
      const { data: product, error: productError } = await db.schema("rss").from("service_products").select("id").eq("service_code", serviceCode).eq("code", packageCode).maybeSingle();
      if (productError) throw productError;
      if (!product) return NextResponse.json({ error: "Kode paket tidak ditemukan pada layanan supplier ini." }, { status: 400 });
      const table = supplier.data === "oldcat" ? "oldcat_vouchers" : "winkyshop_vouchers";
      const { error } = await db.schema("rss").from(table).insert({ code, product_code: packageCode, status: "unused" });
      if (error?.code === "23505") return NextResponse.json({ error: "Kode voucher tersebut sudah pernah disimpan." }, { status: 409 });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }
    if (body.action === "terms") {
      const title = typeof body.title === "string" ? body.title.trim().slice(0, 120) : "";
      const items = Array.isArray(body.items) ? body.items.map((item) => String(item).trim()).filter(Boolean).slice(0, 12) : [];
      if (!title || !items.length || items.some((item) => item.length > 500)) return NextResponse.json({ error: "Judul dan isi syarat wajib diisi." }, { status: 400 });
      const { error } = await db.schema("rss").from("site_settings").upsert({ setting_key: "rss_order_terms", setting_value: { title, items }, updated_at: new Date().toISOString() }, { onConflict: "setting_key" });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });
  } catch (error) {
    console.error("RSS supplier admin save failed", error);
    return NextResponse.json({ error: "Perubahan belum dapat disimpan." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const body = await request.json() as Record<string, unknown>;
    const db = getSupabaseAdmin();
    const table = body.supplier === "oldcat" ? "oldcat_vouchers" : body.supplier === "winkyshop" ? "winkyshop_vouchers" : null;
    if (body.action === "voucher-edit" && table) {
      const { data: row, error: readError } = await db.schema("rss").from(table).select("id,status,reserved_order_id,used_order_id,deleted_at").eq("id", body.id).maybeSingle();
      if (readError) throw readError;
      if (!row || row.deleted_at) return NextResponse.json({ error: "Voucher tidak ditemukan." }, { status: 404 });
      if (row.status !== "unused" || row.reserved_order_id || row.used_order_id) return NextResponse.json({ error: "Voucher yang sedang atau pernah dipakai tidak dapat diedit." }, { status: 409 });
      const code = typeof body.code === "string" ? body.code.trim() : "";
      const packageCode = typeof body.product_code === "string" ? body.product_code.trim() : "";
      const service = body.supplier === "winkyshop" ? "fast" : "slow";
      const { data: product, error: productError } = await db.schema("rss").from("service_products").select("id").eq("service_code", service).eq("code", packageCode).maybeSingle();
      if (productError) throw productError;
      if (!code || !product) return NextResponse.json({ error: "Kode voucher atau paket tidak valid." }, { status: 400 });
      const { error } = await db.schema("rss").from(table).update({ code, product_code: packageCode }).eq("id", body.id);
      if (error?.code === "23505") return NextResponse.json({ error: "Kode voucher sudah digunakan." }, { status: 409 });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }
    if (body.action === "voucher-delete" && table) {
      const { data: row, error: readError } = await db.schema("rss").from(table).select("id,status,reserved_order_id,deleted_at").eq("id", body.id).maybeSingle();
      if (readError) throw readError;
      if (!row || row.deleted_at) return NextResponse.json({ error: "Voucher tidak ditemukan." }, { status: 404 });
      if (row.status === "reserved" || row.reserved_order_id) return NextResponse.json({ error: "Voucher yang sedang direservasi tidak dapat dihapus." }, { status: 409 });
      const { error } = await db.schema("rss").from(table).update({ deleted_at: new Date().toISOString() }).eq("id", body.id);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }
    if (body.action === "product-delete") {
      if (typeof body.id !== "string") return NextResponse.json({ error: "Produk tidak ditemukan." }, { status: 400 });
      const { error } = await db.schema("rss").from("service_products").update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", body.id);
      if (error) throw error;
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: "Aksi tidak dikenal." }, { status: 400 });
  } catch (error) {
    console.error("RSS supplier admin update failed", error);
    return NextResponse.json({ error: "Perubahan belum dapat disimpan." }, { status: 500 });
  }
}
