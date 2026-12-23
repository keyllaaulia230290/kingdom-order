import { NextResponse } from "next/server";
import { verifyAdminSession } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

function denied() {
  return NextResponse.json({ success: false, error: "Akses admin ditolak." }, { status: 401 });
}

export async function GET(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const db = getSupabaseAdmin();
    const [settingsResult, vouchersResult, workerResult, logsResult, ordersResult] = await Promise.all([
      db.schema("rss").from("supplier_settings").select("supplier,is_active,updated_at").order("supplier"),
      db.schema("rss").from("oldcat_vouchers").select("id,code,product_code,status,reserved_order_id,used_order_id,created_at,used_at").order("created_at", { ascending: false }).limit(500),
      db.schema("rss").from("oldcat_worker_status").select("instance_id,is_running,chromium_status,current_order_id,last_seen_at,updated_at").eq("id", 1).maybeSingle(),
      db.schema("rss").from("oldcat_worker_logs").select("id,created_at,level,message,order_id,supplier_order_code").order("created_at", { ascending: false }).limit(200),
      db.schema("rss").from("orders").select("id,transaction_id,product_code,player_name,guild,delivery_status,supplier_status,supplier_error,supplier_order_id,created_at").eq("supplier", "oldcat").order("created_at", { ascending: false }).limit(100),
    ]);
    for (const result of [settingsResult, vouchersResult, workerResult, logsResult, ordersResult]) {
      if (result.error) throw result.error;
    }
    const transactionIds = [...new Set((ordersResult.data || []).map((row) => row.transaction_id).filter(Boolean))];
    let transactions: Array<{ id: string; order_number: string }> = [];
    if (transactionIds.length) {
      const { data, error } = await db.schema("rss").from("transactions").select("id,order_number").in("id", transactionIds);
      if (error) throw error;
      transactions = data || [];
    }
    const numberByTransaction = new Map(transactions.map((row) => [row.id, row.order_number]));
    const status = workerResult.data;
    const seen = status?.last_seen_at ? new Date(status.last_seen_at).getTime() : 0;
    const online = Boolean(status?.is_running && Date.now() - seen < 45000);
    return NextResponse.json({
      success: true,
      data: {
        suppliers: settingsResult.data || [],
        vouchers: vouchersResult.data || [],
        worker: {
          online,
          running: online,
          chromium_status: online ? status?.chromium_status || "stopped" : "stopped",
          last_seen_at: status?.last_seen_at || null,
          current_order_id: online ? status?.current_order_id || null : null,
        },
        logs: logsResult.data || [],
        orders: (ordersResult.data || []).map((row) => ({
          ...row,
          order_number: numberByTransaction.get(row.transaction_id) || "-",
        })),
      },
    });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Gagal memuat data OldCat." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const body = await request.json() as Record<string, unknown>;
    const db = getSupabaseAdmin();
    if (body.action === "supplier") {
      if (body.supplier !== "jualanrss" && body.supplier !== "oldcat") {
        return NextResponse.json({ success: false, error: "Supplier tidak dikenal." }, { status: 400 });
      }
      if (typeof body.is_active !== "boolean") {
        return NextResponse.json({ success: false, error: "Status supplier tidak valid." }, { status: 400 });
      }
      const { error } = await db.schema("rss").from("supplier_settings")
        .upsert({ supplier: body.supplier, is_active: body.is_active, updated_at: new Date().toISOString() }, { onConflict: "supplier" });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }
    if (body.action === "voucher") {
      const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
      const productCode = typeof body.product_code === "string" ? body.product_code.trim() : "";
      if (!code || code.length > 100) return NextResponse.json({ success: false, error: "Isi kode voucher maksimal 100 karakter." }, { status: 400 });
      if (!productCode || productCode.length > 80) return NextResponse.json({ success: false, error: "Isi paket voucher maksimal 80 karakter." }, { status: 400 });
      const { error } = await db.schema("rss").from("oldcat_vouchers").insert({ code, product_code: productCode, status: "unused" });
      if (error?.code === "23505") return NextResponse.json({ success: false, error: "Kode voucher tersebut sudah tersimpan." }, { status: 409 });
      if (error) throw error;
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ success: false, error: "Aksi tidak dikenal." }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Gagal menyimpan data OldCat." }, { status: 500 });
  }
}
