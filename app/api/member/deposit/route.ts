import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseServer } from "@/lib/supabase-server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { createKipayTransaction, kipayQrPath } from "@/lib/kipay";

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
    const db = getSupabaseAdmin();
    const amount = parsed.data.amount;
    const { data: cashbackSetting } = await db.schema("rss").from("site_settings").select("setting_value").eq("setting_key", "deposit_cashback_percent").maybeSingle();
    const cashbackPercent = Number(cashbackSetting?.setting_value ?? 10);
    const cashback = Math.floor(amount * cashbackPercent / 100);
    const { data: deposit, error } = await db.schema("rss").from("wallet_deposits").insert({ user_id: user.id, amount, cashback }).select("id").single();
    if (error) throw error;
    let q: Awaited<ReturnType<typeof createKipayTransaction>>;
    try { q = await createKipayTransaction(amount, `JraPay ${deposit.id.slice(0, 8)}`); }
    catch (providerError) { await db.schema("rss").from("wallet_deposits").update({ status: "failed" }).eq("id", deposit.id); throw providerError; }
    const qrImage = kipayQrPath(q.trx_id);
    const { error: updateError } = await db.schema("rss").from("wallet_deposits").update({ payment_reference: q.trx_id, payment_provider_total: Number(q.amount), payment_url: qrImage, qr_image: qrImage, expires_at: q.expires_at || null }).eq("id", deposit.id);
    if (updateError) throw updateError;
    return NextResponse.json({ success: true, depositId: deposit.id, amount, cashback, totalAmount: Number(q.amount), qrImage, paymentUrl: qrImage, expiresAt: q.expires_at || null });
  } catch (e) {
    console.error("JraPay deposit error", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Deposit gagal dibuat." }, { status: 500 });
  }
}
