import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { isQolbiAjraAuthorized } from '@/lib/qolbiajra-auth';

export const dynamic = 'force-dynamic';
const schema = z.object({ code: z.string().trim().min(1).max(30), name: z.string().trim().min(1).max(100), price: z.coerce.number().int().min(0), price_kd_1: z.coerce.number().int().min(0).nullable().optional(), price_kd_2: z.coerce.number().int().min(0).nullable().optional(), price_kd_3: z.coerce.number().int().min(0).nullable().optional(), cost_price: z.coerce.number().int().min(0).default(0), description: z.string().max(500).default(''), is_active: z.boolean().default(true) });
export async function GET() {
  if (!await isQolbiAjraAuthorized()) return NextResponse.json({ error: 'Tidak memiliki akses.' }, { status: 403 });
  const { data, error } = await getSupabaseAdmin().schema('rss').from('products').select('*').order('code');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } });
}
export async function POST(request: NextRequest) {
  if (!await isQolbiAjraAuthorized()) return NextResponse.json({ error: 'Tidak memiliki akses.' }, { status: 403 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: 'Data produk tidak valid.' }, { status: 400 });
  const { data, error } = await getSupabaseAdmin().schema('rss').from('products').insert(parsed.data).select('*').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data });
}
export async function PATCH(request: NextRequest) {
  if (!await isQolbiAjraAuthorized()) return NextResponse.json({ error: 'Tidak memiliki akses.' }, { status: 403 });
  const body = await request.json();
  const id = z.string().uuid().safeParse(body.id);
  const parsed = schema.partial().safeParse(body);
  if (!id.success || !parsed.success || !Object.keys(parsed.data).length) return NextResponse.json({ error: 'Data produk tidak valid.' }, { status: 400 });
  const { data, error } = await getSupabaseAdmin().schema('rss').from('products').update({ ...parsed.data, updated_at: new Date().toISOString() }).eq('id', id.data).select('*').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ data });
}
export async function DELETE(request: NextRequest) {
  if (!await isQolbiAjraAuthorized()) return NextResponse.json({ error: 'Tidak memiliki akses.' }, { status: 403 });
  const id = z.string().uuid().safeParse(request.nextUrl.searchParams.get('id'));
  if (!id.success) return NextResponse.json({ error: 'ID tidak valid.' }, { status: 400 });
  const db = getSupabaseAdmin();
  const { data: product } = await db.schema('rss').from('products').select('code').eq('id', id.data).single();
  if (!product) return NextResponse.json({ error: 'Produk tidak ditemukan.' }, { status: 404 });
  const { count, error: countError } = await db.schema("rss").from('orders').select('id', { count: 'exact', head: true }).eq('product_code', product.code);
  if (countError) return NextResponse.json({ error: countError.message }, { status: 500 });
  if ((count || 0) > 0) return NextResponse.json({ error: 'Produk sudah pernah dipesan. Nonaktifkan produk, jangan hapus.' }, { status: 409 });
  const { error } = await db.schema('rss').from('products').delete().eq('id', id.data);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
