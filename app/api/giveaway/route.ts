import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { verifyAdminSession } from "@/lib/admin-auth";
export const dynamic = "force-dynamic";

const denied = () =>
  NextResponse.json({ error: "Tidak memiliki akses admin." }, { status: 401 });
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const admin = params.get("admin") === "1";
  if (admin && !verifyAdminSession(request)) return denied();
  const page = Number(params.get("page") || 1);
  const limit = admin || params.get("limit") === "10" ? 10 : 50;
  if (
    !Number.isInteger(page) ||
    !Number.isSafeInteger(page * limit) ||
    page < 1
  )
    return NextResponse.json(
      { error: "Halaman tidak valid." },
      { status: 400 },
    );
  try {
    const db = getSupabaseAdmin();
    const query = admin
      ? db
          .from("giveaway_tickets")
          .select("id,ticket_number,participant_name,whatsapp,created_at", {
            count: "exact",
          })
      : db.rpc(
          "search_giveaway_tickets",
          { term: params.get("q")?.trim() || "" },
          { count: "exact" },
        );
    const { data, error, count } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range((page - 1) * limit, page * limit - 1);
    if (error && error.code !== "PGRST103") throw error;
    const result = {
      tickets: data ?? [],
      totalTickets: count ?? 0,
      page,
      limit,
      totalPages: Math.ceil((count ?? 0) / limit),
    };
    const headers = { "Cache-Control": "private, no-store" };
    if (admin || params.get("q") || page > 1)
      return NextResponse.json(result, { headers });
    const { data: stats } = await db.rpc("get_giveaway_stats");
    const stat = Array.isArray(stats) ? stats[0] : stats;
    return NextResponse.json(
      { ...result, totalParticipants: Number(stat?.total_participants ?? 0) },
      { headers },
    );
  } catch {
    return NextResponse.json({ error: "Gagal memuat tiket." }, { status: 500 });
  }
}

async function addBulk(input: string) {
  const failures: { line: number; ticket: string; reason: string }[] = [];
  const seen = new Map<string, number>();
  const entries: {
    ticket_number: string;
    participant_name: string;
    whatsapp: string;
  }[] = [];
  input.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const parts = raw.split(":").map((s) => s.trim());
    const [ticket_number, participant_name, whatsapp] = parts;
    const line = i + 1,
      key = ticket_number.toLowerCase();
    let reason = "";
    if (parts.length !== 3 || parts.some((s) => !s))
      reason = "Gunakan NomorTiket:NamaPeserta:NomorWhatsApp.";
    else if (!/^\+?\d+$/.test(whatsapp)) reason = "Nomor WhatsApp tidak valid.";
    else if (parts.some((s) => s.includes("\0")) || ticket_number.length > 600)
      reason = "Karakter tidak valid atau nomor tiket terlalu panjang.";
    else if (seen.has(key)) reason = "Duplikat baris " + seen.get(key) + ".";
    if (reason) {
      failures.push({ line, ticket: ticket_number, reason });
      return;
    }
    seen.set(key, line);
    entries.push({ ticket_number, participant_name, whatsapp });
  });
  const db = getSupabaseAdmin();
  let added = 0;
  for (let i = 0; i < entries.length; i += 250) {
    const batch = entries.slice(i, i + 250);
    const { data, error } = await db.rpc("add_giveaway_tickets", {
      entries: batch,
    });
    const inserted = new Set(
      (data ?? []).map((r: { ticket_number: string }) => r.ticket_number),
    );
    for (const { ticket_number: ticket } of batch) {
      if (inserted.has(ticket)) added++;
      else
        failures.push({
          line: seen.get(ticket.toLowerCase())!,
          ticket,
          reason: error
            ? "Penyimpanan gagal. Periksa database dan migrasi Giveaway."
            : "Nomor tiket sudah terdaftar.",
        });
    }
  }
  return NextResponse.json({
    added,
    failed: failures.length,
    failures: failures.sort((a, b) => a.line - b.line),
  });
}
export async function POST(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const b = await request.json();
    if (typeof b.bulk === "string") return await addBulk(b.bulk);
    const ticket_number = String(b.ticket_number || "").trim(),
      participant_name = String(b.participant_name || "").trim(),
      whatsapp = String(b.whatsapp || "").trim();
    if (!ticket_number || !participant_name || !whatsapp)
      return NextResponse.json(
        { error: "Nomor tiket, nama, dan WhatsApp wajib diisi." },
        { status: 400 },
      );
    const { data, error } = await getSupabaseAdmin()
      .from("giveaway_tickets")
      .insert({ ticket_number, participant_name, whatsapp })
      .select("*")
      .single();
    if (error?.code === "23505")
      return NextResponse.json(
        { error: "Nomor tiket sudah terdaftar." },
        { status: 409 },
      );
    if (error) throw error;
    return NextResponse.json({ ticket: data }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Gagal menambahkan tiket." },
      { status: 400 },
    );
  }
}
export async function PATCH(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const b = await request.json();
    if (!b.id)
      return NextResponse.json(
        { error: "ID tiket wajib diisi." },
        { status: 400 },
      );
    const update: {
      ticket_number?: string;
      participant_name?: string;
      whatsapp?: string;
    } = {};
    const editableFields = [
      "ticket_number",
      "participant_name",
      "whatsapp",
    ] as const;
    for (const k of editableFields) {
      if (b[k] !== undefined) {
        update[k] = String(b[k] ?? "").trim();
        if (!update[k])
          return NextResponse.json(
            { error: "Kolom wajib diisi." },
            { status: 400 },
          );
      }
    }
    const { data, error } = await getSupabaseAdmin()
      .from("giveaway_tickets")
      .update(update)
      .eq("id", b.id)
      .select("*")
      .single();
    if (error?.code === "23505")
      return NextResponse.json(
        { error: "Nomor tiket sudah terdaftar." },
        { status: 409 },
      );
    if (error) throw error;
    return NextResponse.json({ ticket: data });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Gagal mengubah tiket." },
      { status: 400 },
    );
  }
}
export async function DELETE(request: Request) {
  if (!verifyAdminSession(request)) return denied();
  try {
    const { id } = await request.json();
    if (!id)
      return NextResponse.json(
        { error: "ID tiket wajib diisi." },
        { status: 400 },
      );
    const { error } = await getSupabaseAdmin()
      .from("giveaway_tickets")
      .delete()
      .eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Gagal menghapus tiket." },
      { status: 400 },
    );
  }
}
