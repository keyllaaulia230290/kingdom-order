import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { normalizeMemberPhone } from "@/lib/member-otp";

export const dynamic = "force-dynamic";

type BotRow = {
  id: string;
  customer_id: string;
  nickname: string;
  bot_code: string;
  package: string;
  started_at: string | null;
  expired_at: string | null;
  status: string;
};

function maskPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length < 7 ? "Nomor terhubung" : `${digits.slice(0, 4)}••••${digits.slice(-3)}`;
}

export async function GET(request: Request) {
  const input = new URL(request.url).searchParams.get("q")?.trim() || "";
  if (!input || input.length > 100) return NextResponse.json({ error: "Masukkan IGG ID, nama bot, atau nomor telepon yang valid." }, { status: 400 });
  const db = getSupabaseAdmin();
  let rows: BotRow[] = [];
  let searchType: "igg" | "name" | "phone" = "name";

  const digits = input.replace(/\D/g, "");
  const isPhone = (/^[+\d\s()-]+$/.test(input) && (input.trim().startsWith("+") || input.trim().startsWith("0") || digits.length >= 11));

  if (isPhone) {
    let normalized: string;
    try { normalized = normalizeMemberPhone(input); }
    catch { return NextResponse.json({ error: "Format nomor telepon tidak valid." }, { status: 400 }); }
    searchType = "phone";
    const suffix = normalized.slice(-9);
    const { data: customers, error: customerError } = await db.from("bot_customers")
      .select("id,phone").ilike("phone", `%${suffix}`).limit(1000);
    if (customerError) return NextResponse.json({ error: "Pencarian nomor telepon belum berhasil." }, { status: 500 });
    const matched = (customers || []).filter((customer) => {
      try { return normalizeMemberPhone(String(customer.phone || "")) === normalized; }
      catch { return false; }
    });
    const customerIds = [...new Set(matched.map((customer) => String(customer.id)))];
    if (customerIds.length) {
      const { data, error } = await db.from("bot_accounts")
        .select("id,customer_id,nickname,bot_code,package,started_at,expired_at,status")
        .in("customer_id", customerIds).order("nickname", { ascending: true });
      if (error) return NextResponse.json({ error: "Pencarian bot belum berhasil." }, { status: 500 });
      rows = (data || []) as BotRow[];
    }
  } else if (/^\d+$/.test(input)) {
    searchType = "igg";
    const { data, error } = await db.from("bot_accounts")
      .select("id,customer_id,nickname,bot_code,package,started_at,expired_at,status")
      .eq("bot_code", input);
    if (error) return NextResponse.json({ error: "Pencarian IGG ID belum berhasil." }, { status: 500 });
    rows = (data || []) as BotRow[];
  } else {
    const keyword = input.replace(/[%_,]/g, " ").trim();
    if (!keyword) return NextResponse.json({ error: "Masukkan kata pencarian yang valid." }, { status: 400 });
    const { data, error } = await db.from("bot_accounts")
      .select("id,customer_id,nickname,bot_code,package,started_at,expired_at,status")
      .ilike("nickname", `%${keyword}%`).order("nickname", { ascending: true });
    if (error) return NextResponse.json({ error: "Pencarian nama bot belum berhasil." }, { status: 500 });
    rows = (data || []) as BotRow[];
  }

  const customerIds = [...new Set(rows.map((row) => row.customer_id).filter(Boolean))];
  const phoneByCustomer = new Map<string, string>();
  if (customerIds.length) {
    const { data: customers } = await db.from("bot_customers").select("id,phone").in("id", customerIds);
    for (const customer of customers || []) phoneByCustomer.set(String(customer.id), String(customer.phone || ""));
  }
  return NextResponse.json({
    searchType,
    results: rows.map((row) => ({
      id: row.id,
      nickname: row.nickname,
      bot_code: row.bot_code,
      package: row.package,
      started_at: row.started_at,
      expired_at: row.expired_at,
      status: row.status,
      linked_phone: phoneByCustomer.get(row.customer_id) ? maskPhone(phoneByCustomer.get(row.customer_id)!) : null,
    })),
  }, { headers: { "Cache-Control": "no-store" } });
}
