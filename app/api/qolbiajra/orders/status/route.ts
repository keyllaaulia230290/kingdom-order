import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";

const schema = z.object({ id: z.string().uuid(), status: z.enum(["queued", "processing", "submitted", "manual_review", "cancelled"]) });
export async function PATCH(request: NextRequest) {
  if (!(await isQolbiAjraAuthorized())) return NextResponse.json({ error: "Tidak memiliki akses." }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "ID atau status tidak valid." }, { status: 400 });
  const { data, error } = await getSupabaseAdmin().schema("rss").rpc("admin_set_delivery_status", {
    p_order_id: parsed.data.id,
    p_status: parsed.data.status,
    p_admin_email: process.env.ADMIN_EMAIL || null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.success) return NextResponse.json({ error: `Status tidak dapat diubah: ${data?.reason || "UNKNOWN"}` }, { status: 409 });
  if (parsed.data.status === "cancelled") {
    const db = getSupabaseAdmin();
    const { data: order } = await db.schema("rss").from("orders").select("id,player_name,transactions(order_number,customers(name,whatsapp))").eq("id", parsed.data.id).single();
    const transaction = Array.isArray(order?.transactions) ? order?.transactions[0] : order?.transactions;
    const customer = Array.isArray(transaction?.customers) ? transaction?.customers[0] : transaction?.customers;
    if (order && customer?.whatsapp) {
      const { error: notifyError } = await db.schema("rss").from("whatsapp_event_outbox").upsert({
        order_id: order.id,
        event_type: "order_cancelled",
        recipient: customer.whatsapp,
        message: `❌ *AJRAGAMING — PESANAN DIBATALKAN*\n\nHalo ${customer?.name || "Kak"}! Pesanan kamu telah dibatalkan oleh admin.\n\n━━━━━━━━━━━━━━━━━━\n🧾 Order: *${transaction?.order_number || order.id}*\n🎮 Player: ${order.player_name}\n📌 Status: *DIBATALKAN*\n━━━━━━━━━━━━━━━━━━\n\nJika kamu membutuhkan informasi lebih lanjut, silakan hubungi Customer Service AJRAGAMING.\n\n💙 Terima kasih.`,
        state: "PENDING",
      }, { onConflict: "order_id,event_type", ignoreDuplicates: true });
      if (notifyError) console.error("Cancel notification queue failed", notifyError.message);
    }
  }
  return NextResponse.json({ data });
}
