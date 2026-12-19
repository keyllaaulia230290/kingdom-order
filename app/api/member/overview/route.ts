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
    db.schema("rss").from("member_profiles").select("display_name,whatsapp,email,created_at").eq("user_id", user.id).maybeSingle(),
    db.schema("rss").from("member_wallets").select("balance").eq("user_id", user.id).maybeSingle(),
    db.schema("rss").from("transactions").select("id,order_number,total,payment_status,created_at").eq("member_id", user.id).eq("transaction_type", "order").order("created_at", { ascending: false }).limit(30),
    db.schema("rss").from("wallet_transactions").select("id,type,amount,description,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const error = profile.error || wallet.error || transactions.error || deposits.error;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const phone = String(profile.data?.whatsapp || "").replace(/\D/g, "");
  let bots: Array<Record<string, unknown>> = [];
  if (phone) {
    const variants=[phone,phone.startsWith("0")?`62${phone.slice(1)}`:phone.startsWith("8")?`62${phone}`:phone,phone.startsWith("62")?`0${phone.slice(2)}`:phone];
    const { data: customers, error: customerError } = await db.from("bot_customers").select("id,phone").in("phone",variants);
    if (customerError) return NextResponse.json({ error: customerError.message }, { status: 500 });
    const customerIds = (customers || []).map((c) => c.id);
    if (customerIds.length) {
      const { data: linkedBots, error: botError } = await db.from("bot_accounts").select("id,nickname,bot_code,package,started_at,expired_at,status,customer_id").in("customer_id", customerIds).order("expired_at", { ascending: true });
      if (botError) return NextResponse.json({ error: botError.message }, { status: 500 });
      bots = linkedBots || [];
    }
  }
  const { data: supportSetting } = await db.schema("rss").from("site_settings").select("setting_value").eq("setting_key", "support_whatsapp").maybeSingle();
  const balance=Number(wallet.data?.balance||0);
  return NextResponse.json({ cashbackPercent: 10, platinumDiscountPercent: balance>=250000?15:0, platinumMinimumBalance:250000, isPlatinum:balance>=250000, user: { id: user.id, email: user.email }, profile: profile.data, balance, orders: transactions.data || [], walletTransactions: deposits.data || [], bots, supportWhatsApp: String(supportSetting?.setting_value || "6285885385659").replace(/\D/g, "") });
}
