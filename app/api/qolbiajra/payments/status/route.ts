import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({ id: z.string().uuid(), status: z.enum(["paid", "failed", "expired"]) });

export async function PATCH(request: NextRequest) {
  if (!(await isQolbiAjraAuthorized())) return NextResponse.json({ error: "Tidak memiliki akses." }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Data status pembayaran tidak valid." }, { status: 400 });
  const db = getSupabaseAdmin();
  const { data: result, error } = await db.schema("rss").rpc("admin_set_payment_status", {
    p_transaction_id: parsed.data.id,
    p_status: parsed.data.status,
    p_admin_email: process.env.ADMIN_EMAIL || null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!result?.success) return NextResponse.json({ error: `Status tidak dapat diubah: ${result?.reason || "UNKNOWN"}` }, { status: 409 });

  if (parsed.data.status === "paid") {
    const { data: tx } = await db.schema("rss").from("transactions")
      .select("id,order_number,customers(name,whatsapp)")
      .eq("id", parsed.data.id).single();
    const customer = Array.isArray(tx?.customers) ? tx?.customers[0] : tx?.customers;
    if (tx && customer?.whatsapp) {
      const { data: orders } = await db.schema("rss").from("orders").select("id,player_name,product_code").eq("transaction_id", tx.id);
      if (orders?.length) {
        const { error: outboxError } = await db.schema("rss").from("whatsapp_event_outbox").upsert(orders.map((order) => ({
          order_id: order.id,
          event_type: "payment_confirmed",
          recipient: customer.whatsapp,
          message: `Pembayaran AJRAGAMING untuk pesanan ${tx.order_number} sudah dikonfirmasi admin. Pengiriman ${order.player_name} (paket ${order.product_code}) akan diproses.`,
          state: "PENDING",
        })), { onConflict: "order_id,event_type", ignoreDuplicates: true });
        if (outboxError) console.error("Manual payment notification queue failed", outboxError.message);
      }
    }
  }

  return NextResponse.json({ success: true, result });
}
