import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseServer } from "@/lib/supabase-server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({ amount: z.number().int().min(20000).max(10000000) });
export async function POST(request: Request) {
  try {
    const auth = await getSupabaseServer();
    const { data: { user } } = await auth.auth.getUser();
    if (!user) return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Minimal deposit Rp20.000." }, { status: 400 });
    const accountId = process.env.BUATQRIS_ACCOUNT_ID;
    const secretToken = process.env.BUATQRIS_SECRET_TOKEN;
    if (!accountId || !secretToken) return NextResponse.json({ error: "Konfigurasi QRIS belum lengkap." }, { status: 503 });
    const db = getSupabaseAdmin();
    const amount = parsed.data.amount;
    const { data: deposit, error } = await db.schema("rss").from("wallet_deposits").insert({ user_id: user.id, amount, cashback: Math.floor(amount * 0.05) }).select("id").single();
    if (error) throw error;
    const form = new URLSearchParams({ action: "api_create_qris", account_id: accountId, secret_token: secretToken, amount: String(amount), description: `JraPay ${deposit.id.slice(0, 8)}`, fee_by: "user", app_name: "AJRASTORE", app_version: "1.0.0" });
    const response = await fetch(process.env.BUATQRIS_BASE_URL || "https://api.buatqris.site", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString(), cache: "no-store" });
    const result = await response.json();
    if (!response.ok || !result.success || !result.data?.transaction_id) {
      await db.schema("rss").from("wallet_deposits").update({ status: "failed" }).eq("id", deposit.id);
      return NextResponse.json({ error: result.message || "Gagal membuat QRIS deposit." }, { status: 502 });
    }
    const q = result.data;
    const { error: updateError } = await db.schema("rss").from("wallet_deposits").update({ payment_reference: String(q.transaction_id), payment_provider_total: Number(q.total_amount), payment_url: q.payment_url || q.qr_url || null, qr_image: q.qr_url || q.qris_image || null, expires_at: q.expired_at || null }).eq("id", deposit.id);
    if (updateError) throw updateError;
    return NextResponse.json({ success: true, depositId: deposit.id, amount, cashback: Math.floor(amount * 0.05), totalAmount: Number(q.total_amount), qrImage: q.qr_url || q.qris_image || null, paymentUrl: q.payment_url || null, expiresAt: q.expired_at || null });
  } catch (e) {
    console.error("JraPay deposit error", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Deposit gagal dibuat." }, { status: 500 });
  }
}
