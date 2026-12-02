import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File)) return NextResponse.json({ error: 'File screenshot tidak ditemukan.' }, { status: 400 });
    if (!file.type.startsWith('image/') || file.size > 8 * 1024 * 1024) return NextResponse.json({ error: 'Gunakan gambar maksimal 8 MB.' }, { status: 400 });
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
    const path = `${new Date().toISOString().slice(0, 10)}/${crypto.randomUUID()}.${ext}`;
    const supabase = getSupabaseAdmin();
    const { error } = await supabase.storage.from('order-screenshots').upload(path, file, { contentType: file.type, upsert: false });
    if (error) throw error;
    return NextResponse.json({ path });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Upload gagal.' }, { status: 500 });
  }
}
