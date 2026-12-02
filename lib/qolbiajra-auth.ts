import 'server-only';
import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getSupabaseServer } from '@/lib/supabase-server';

export async function isQolbiAjraAuthorized() {
  const secret = process.env.AJRA_ADMIN_API_TOKEN || '';
  const store = await cookies();
  const value = store.get('ajra_admin_session')?.value || '';
  const [expires, supplied] = value.split('.');
  if (secret && expires && supplied && /^\d+$/.test(expires) && Number(expires) >= Date.now()) {
    const expected = createHmac('sha256', secret).update(expires).digest('hex');
    const a = Buffer.from(supplied); const b = Buffer.from(expected);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  const allowed = (process.env.AJRA_ADMIN_EMAILS || 'ajra12684@gmail.com').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
  if (!allowed.length) return false;
  try { const auth = await getSupabaseServer(); const { data: { user } } = await auth.auth.getUser(); return Boolean(user?.email && allowed.includes(user.email.toLowerCase())); } catch { return false; }
}
