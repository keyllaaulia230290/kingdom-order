import 'server-only';
import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'node:crypto';

export async function isQolbiAjraAuthorized() {
  const secret = process.env.AJRA_ADMIN_API_TOKEN || '';
  if (!secret) return false;
  const store = await cookies();
  const value = store.get('ajra_admin_session')?.value || '';
  const [expires, supplied] = value.split('.');
  if (!expires || !supplied || !/^\\d+$/.test(expires) || Number(expires) < Date.now()) return false;
  const expected = createHmac('sha256', secret).update(expires).digest('hex');
  const a = Buffer.from(supplied); const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
