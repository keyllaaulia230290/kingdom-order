import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAdminSession } from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

const packageInput = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(2).max(80),
  duration_days: z.number().int().min(1).max(36500),
  price: z.number().int().min(0).max(1_000_000_000),
  is_active: z.boolean(),
  sort_order: z.number().int().min(0).max(1000).default(0),
});

function denied() {
  return NextResponse.json({ error: "Akses admin ditolak." }, { status: 401 });
}

export async function GET(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const db = getSupabaseAdmin();
    const [packageResult, transactionResult] = await Promise.all([
      db.from("bot_renewal_packages").select("id,code,name,duration_days,price,is_active,sort_order,updated_at").order("sort_order"),
      db.from("bot_renewal_transactions").select("id,buyer_name,buyer_phone,package_name,duration_days,unit_price,bot_count,subtotal,discount,promo_code,total,payment_status,renewal_status,payment_reference,created_at,paid_at").order("created_at", { ascending: false }).limit(200),
    ]);
    if (packageResult.error) throw packageResult.error;
    if (transactionResult.error) throw transactionResult.error;
    const ids = (transactionResult.data || []).map((item) => item.id);
    const { data: botRows, error: botError } = ids.length
      ? await db.from("bot_renewal_transaction_bots").select("transaction_id,bot_name,igg_id,linked_phone,expiry_before,expiry_after,renewal_status,failure_message,extended_at").in("transaction_id", ids)
      : { data: [], error: null };
    if (botError) throw botError;
    const byTransaction = new Map<string, typeof botRows>();
    for (const bot of botRows || []) byTransaction.set(bot.transaction_id, [...(byTransaction.get(bot.transaction_id) || []), bot]);
    return NextResponse.json({
      packages: packageResult.data || [],
      transactions: (transactionResult.data || []).map((transaction) => ({ ...transaction, bots: byTransaction.get(transaction.id) || [] })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal memuat paket dan riwayat perpanjangan." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const body = await request.json() as Record<string, unknown>;
    const db = getSupabaseAdmin();
    if (body.action === "retry") {
      const id = z.string().uuid().safeParse(body.id);
      if (!id.success) return NextResponse.json({ error: "ID transaksi tidak valid." }, { status: 400 });
      const { data, error } = await db.rpc("confirm_bot_renewal_transaction_paid", {
        p_transaction_id: id.data,
        p_paid_at: new Date().toISOString(),
      });
      if (error || !data?.success) return NextResponse.json({ error: error?.message || "Ada bot yang masih gagal diperpanjang; cek status tiap bot." }, { status: 409 });
      return NextResponse.json({ success: true });
    }
    const parsed = packageInput.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "Nama, durasi, harga, atau status paket tidak valid." }, { status: 400 });
    if (parsed.data.is_active && parsed.data.price <= 0) return NextResponse.json({ error: "Paket aktif harus memiliki harga lebih dari Rp0." }, { status: 400 });
    const { data, error } = await db.from("bot_renewal_packages").insert(parsed.data).select("id,code,name,duration_days,price,is_active,sort_order").single();
    if (error) return NextResponse.json({ error: error.code === "23505" ? "Kode paket sudah digunakan." : error.message }, { status: 400 });
    return NextResponse.json({ data });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal menyimpan paket." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const body = await request.json() as Record<string, unknown>;
    const id = z.string().uuid().safeParse(body.id);
    if (!id.success) return NextResponse.json({ error: "ID paket tidak valid." }, { status: 400 });
    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) {
      const value = z.string().trim().min(2).max(80).safeParse(body.name);
      if (!value.success) return NextResponse.json({ error: "Nama paket tidak valid." }, { status: 400 });
      patch.name = value.data;
    }
    if (body.duration_days !== undefined) {
      const value = z.number().int().min(1).max(36500).safeParse(body.duration_days);
      if (!value.success) return NextResponse.json({ error: "Durasi paket tidak valid." }, { status: 400 });
      patch.duration_days = value.data;
    }
    if (body.price !== undefined) {
      const value = z.number().int().min(0).max(1_000_000_000).safeParse(body.price);
      if (!value.success) return NextResponse.json({ error: "Harga paket tidak valid." }, { status: 400 });
      patch.price = value.data;
    }
    if (body.is_active !== undefined) {
      const value = z.boolean().safeParse(body.is_active);
      if (!value.success) return NextResponse.json({ error: "Status paket tidak valid." }, { status: 400 });
      patch.is_active = value.data;
    }
    if (body.sort_order !== undefined) {
      const value = z.number().int().min(0).max(1000).safeParse(body.sort_order);
      if (!value.success) return NextResponse.json({ error: "Urutan paket tidak valid." }, { status: 400 });
      patch.sort_order = value.data;
    }
    if (!Object.keys(patch).length) return NextResponse.json({ error: "Tidak ada perubahan paket." }, { status: 400 });
    const { data: current, error: currentError } = await getSupabaseAdmin().from("bot_renewal_packages")
      .select("id,price,is_active").eq("id", id.data).maybeSingle();
    if (currentError) throw currentError;
    if (!current) return NextResponse.json({ error: "Paket tidak ditemukan." }, { status: 404 });
    const nextPrice = Number(patch.price ?? current.price);
    const nextActive = Boolean(patch.is_active ?? current.is_active);
    if (nextActive && nextPrice <= 0) return NextResponse.json({ error: "Paket aktif harus memiliki harga lebih dari Rp0." }, { status: 400 });
    const { data, error } = await getSupabaseAdmin().from("bot_renewal_packages")
      .update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id.data)
      .select("id,code,name,duration_days,price,is_active,sort_order,updated_at").single();
    if (error) throw error;
    return NextResponse.json({ data });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal memperbarui paket." }, { status: 500 });
  }
}
