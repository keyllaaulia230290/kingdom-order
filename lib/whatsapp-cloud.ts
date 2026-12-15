type JsonObject = Record<string, unknown>;
export function normalizeWhatsAppPhone(value: string) {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  if (digits.startsWith('8')) digits = `62${digits}`;
  if (!/^\d{10,15}$/.test(digits)) throw new Error('Nomor WhatsApp tidak valid.');
  return digits;
}
function config() {
  const base = process.env.BAILEYS_WORKER_URL?.replace(/\/$/, '');
  const key = process.env.BAILEYS_API_KEY;
  if (!base || !key) throw new Error('BAILEYS_WORKER_URL dan BAILEYS_API_KEY wajib dikonfigurasi.');
  return { base, key };
}
async function request(path: string, init: RequestInit = {}) {
  const { base, key } = config();
  const response = await fetch(`${base}${path}`, { ...init, headers: { 'X-Api-Key': key, 'Content-Type': 'application/json', ...(init.headers || {}) }, cache: 'no-store', signal: AbortSignal.timeout(20000) });
  const payload = await response.json().catch(() => ({})) as JsonObject;
  if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : `Baileys worker HTTP ${response.status}`);
  return payload;
}
export async function sendWhatsAppText(to: string, body: string) { return request('/send', { method: 'POST', body: JSON.stringify({ to: normalizeWhatsAppPhone(to), text: body }) }); }
export async function sendWhatsAppButtons(to: string, body: string, buttons: { id: string; title: string }[]) {
  return sendWhatsAppText(to, `${body}\n\n${buttons.slice(0, 3).map((b,i) => `${i+1}. ${b.title} (${b.id})`).join('\n')}\nBalas dengan nomor atau ID pilihan.`);
}
export async function sendWhatsAppList(to: string, body: string, _button: string, sections: { title: string; rows: { id: string; title: string; description?: string }[] }[]) {
  return sendWhatsAppText(to, `${body}\n\n${sections.flatMap(s => s.rows).map((r,i) => `${i+1}. ${r.title} — ${r.description || r.id} (${r.id})`).join('\n')}\nBalas dengan nomor atau ID pilihan.`);
}
export async function sendWhatsAppTemplate(to: string, _name: string, _language: string, components: unknown[] = []) {
  const code = components.flatMap(c => c && typeof c === 'object' && Array.isArray((c as JsonObject).parameters) ? (c as JsonObject).parameters as unknown[] : []).map(p => p && typeof p === 'object' ? (p as JsonObject).text : undefined).find(v => typeof v === 'string') || '';
  return sendWhatsAppText(to, `Kode verifikasi AJRAGAMING: ${code}. Berlaku 5 menit. Jangan bagikan kode ini kepada siapa pun.`);
}
export async function getBaileysSession() { return request('/status'); }
export async function startBaileysSession() { await request('/start', { method: 'POST', body: '{}' }); return getBaileysSession(); }
export async function getBaileysQr() { return request('/qr'); }
export function verifyBaileysWebhook(request: Request) { const expected = process.env.BAILEYS_WEBHOOK_SECRET; return !!expected && request.headers.get('x-ajra-baileys-secret') === expected; }
