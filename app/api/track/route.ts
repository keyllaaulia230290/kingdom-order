import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getJualanRssOrder } from "@/lib/jualanrss";

export const dynamic = "force-dynamic";
const querySchema = z.string().trim().min(6).max(80).regex(/^[A-Za-z0-9-]+$/);

export async function GET(request: NextRequest) {
  const orderNumber = querySchema.safeParse(request.nextUrl.searchParams.get("orderNumber") || "");
  if (!orderNumber.success) return NextResponse.json({ error: "Nomor pesanan tidak valid." }, { status: 400 });
  try {
    const db = getSupabaseAdmin();
    const { data: tx, error: txError } = await db.schema("rss").from("transactions")
      .select("id,order_number,total,payment_status,created_at,paid_at,payment_expires_at")
      .eq("order_number", orderNumber.data.toUpperCase()).maybeSingle();
    if (txError) throw txError;
    if (!tx) return NextResponse.json({ error: "Pesanan tidak ditemukan." }, { status: 404 });
    const { data: orders, error: orderError } = await db.schema("rss").from("orders")
      .select("id,supplier,product_code,player_name,guild,kingdom,x,y,delivery_status,supplier_status,supplier_order_id,created_at")
      .eq("transaction_id", tx.id).order("created_at", { ascending: true });
    if (orderError) throw orderError;
    const refreshed = await Promise.all((orders || []).map(async (order) => {
      if (!order.supplier_order_id || order.supplier === "oldcat") return order;
      try {
        const supplier = await getJualanRssOrder(String(order.supplier_order_id));
        const detail = supplier.order || {};
        const status = String(detail.status || "").toLowerCase();
        const mapped = status === "completed" ? "completed" : status === "cancelled" ? "cancelled" : status === "processing" ? "processing" : "queued";
        await db.schema("rss").from("orders").update({ delivery_status: mapped }).eq("id", order.id);
        return { ...order, delivery_status: mapped, supplier_status: detail.status || order.supplier_status, supplier_detail: detail };
      } catch (error) {
        console.error("JualanRSS live status lookup failed", error);
        return order;
      }
    }));
    return NextResponse.json({
      order_number: tx.order_number,
      total: Number(tx.total),
      payment_status: tx.payment_status,
      created_at: tx.created_at,
      paid_at: tx.paid_at,
      payment_expires_at: tx.payment_expires_at,
      orders: refreshed.map((order) => ({
        player_name: order.player_name,
        guild: order.guild,
        kingdom: order.kingdom,
        x: order.x,
        y: order.y,
        product_code: order.product_code,
        supplier: order.supplier,
        supplier_order_id: order.supplier_order_id,
        delivery_status: order.delivery_status,
        supplier_status: order.supplier_status,
        delivery: ("supplier_detail" in order && order.supplier_detail && typeof order.supplier_detail === "object" ? (order.supplier_detail as { delivery?: unknown }).delivery : null) || null,
      })),
    }, { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } });
  } catch (error) {
    console.error("Order tracking error", error);
    return NextResponse.json({ error: "Gagal mengambil status pesanan." }, { status: 500 });
  }
}
