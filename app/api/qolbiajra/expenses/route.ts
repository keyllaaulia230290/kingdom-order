import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";

export const dynamic = "force-dynamic";
const schema = z.object({ category: z.string().trim().min(2).max(80), amount: z.coerce.number().int().positive(), note: z.string().trim().max(500).default(""), spent_at: z.string().date().optional() });

export async function GET() {
  if (!(await isQolbiAjraAuthorized())) return NextResponse.json({ error: "Tidak memiliki akses." }, { status: 403 });
  const { data, error } = await getSupabaseAdmin().schema("rss").from("expenses").select("*").order("spent_at", { ascending: false }).limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data: data || [] }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  if (!(await isQolbiAjraAuthorized())) return NextResponse.json({ error: "Tidak memiliki akses." }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Data pengeluaran tidak valid." }, { status: 400 });
  const { data, error } = await getSupabaseAdmin().schema("rss").from("expenses").insert(parsed.data).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data }, { status: 201 });
}
