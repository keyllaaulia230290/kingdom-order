import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const transactionId = request.nextUrl.searchParams.get("transactionId");

    if (
      !transactionId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        transactionId,
      )
    ) {
      return NextResponse.json(
        { success: false, message: "ID transaksi tidak valid." },
        { status: 400 },
      );
    }

    const supabase = getSupabaseAdmin();

    const { data: transaction, error } = await supabase
      .schema("rss").from("transactions")
      .select("id,order_number,payment_status,total,paid_at")
      .eq("id", transactionId)
      .maybeSingle();

    if (error) {
      console.error("PAYMENT STATUS ERROR:", error);

      return NextResponse.json(
        { success: false, message: "Gagal memeriksa pembayaran." },
        { status: 500 },
      );
    }

    if (!transaction) {
      return NextResponse.json(
        { success: false, message: "Transaksi tidak ditemukan." },
        { status: 404 },
      );
    }

    const { data: orders, error: ordersError } = await supabase
      .schema("rss").from("orders")
      .select("delivery_status")
      .eq("transaction_id", transaction.id);

    if (ordersError) {
      console.error("ORDER STATUS ERROR:", ordersError);

      return NextResponse.json(
        { success: false, message: "Gagal memeriksa status pesanan." },
        { status: 500 },
      );
    }

    return NextResponse.json(
      {
        success: true,
        orderNumber: transaction.order_number,
        paymentStatus: transaction.payment_status,
        total: Number(transaction.total),
        paidAt: transaction.paid_at,
        deliveryStatuses: (orders || []).map(
          (order) => order.delivery_status,
        ),
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      },
    );
  } catch (error) {
    console.error("PAYMENT STATUS API ERROR:", error);

    return NextResponse.json(
      { success: false, message: "Terjadi kesalahan server." },
      { status: 500 },
    );
  }
}