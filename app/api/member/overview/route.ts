import { NextResponse } from "next/server";
import { getSupabaseServer } from "@/lib/supabase-server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export async function GET() {
  const auth = await getSupabaseServer();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Silakan login terlebih dahulu." }, { status: 401 });
  const db = getSupabaseAdmin();
  const [profile, wallet, transactions, deposits] = await Promise.all([
    db.schema("rss").from("member_profiles").select("display_name,whatsapp,created_at").eq("user_id", user.id).maybeSingle(),
    db.schema("rss").from("member_wallets").select("balance").eq("user_id", user.id).maybeSingle(),
    db.schema("rss").from("transactions").select("id,order_number,total,payment_status,created_at").eq("member_id", user.id).eq("transaction_type", "order").order("created_at", { ascending: false }).limit(30),
    db.schema("rss").from("wallet_transactions").select("id,type,amount,description,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const error = profile.error || wallet.error || transactions.error || deposits.error;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ user: { id: user.id, email: user.email }, profile: profile.data, balance: Number(wallet.data?.balance || 0), orders: transactions.data || [], walletTransactions: deposits.data || [] });
}
