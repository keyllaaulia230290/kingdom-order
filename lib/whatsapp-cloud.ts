type JsonObject = Record<string, unknown>;

/** WAHA adapter. Kept at the old import path to avoid breaking existing callers. */
export function normalizeWhatsAppPhone(value: string) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  if (digits.startsWith("8")) digits = `62${digits}`;
  if (!/^\d{10,15}$/.test(digits)) throw new Error("Nomor WhatsApp tidak valid.");
  return digits;
}

function config() {
  const base = process.env.WAHA_BASE_URL?.replace(/\/$/, "");
  const key = process.env.WAHA_API_KEY;
  if (!base || !key) throw new Error("WAHA_BASE_URL dan WAHA_API_KEY wajib dikonfigurasi.");
  return { base, key, session: process.env.WAHA_SESSION || "default" };
}

async function request(path: string, init: RequestInit = {}) {
  const { base, key } = config();
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: { "X-Api-Key": key, "Content-Type": "application/json", ...(init.headers || {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const text = await response.text();
  let payload: JsonObject = {};
  try { payload = text ? JSON.parse(text) as JsonObject : {}; } catch { payload = { message: text }; }
  if (!response.ok) {
    const message = typeof payload.message === "string" ? payload.message : typeof payload.error === "string" ? payload.error : `WAHA API ${response.status}`;
    throw new Error(message);
  }
  return payload;
}

export async function sendWhatsAppText(to: string, body: string) {
  const { session } = config();
  return request("/api/sendText", { method: "POST", body: JSON.stringify({ session, chatId: `${normalizeWhatsAppPhone(to)}@c.us`, text: body }) });
}
export async function sendWhatsAppButtons(to: string, body: string, buttons: { id: string; title: string }[]) {
  const lines = buttons.slice(0, 3).map((b, i) => `${i + 1}. ${b.title} (${b.id})`).join("\n");
  return sendWhatsAppText(to, `${body}\n\n${lines}\nBalas dengan nomor atau ID pilihan.`);
}
export async function sendWhatsAppList(to: string, body: string, _button: string, sections: { title: string; rows: { id: string; title: string; description?: string }[] }[]) {
  const rows = sections.flatMap(s => s.rows).map((r, i) => `${i + 1}. ${r.title} — ${r.description || r.id} (${r.id})`).join("\n");
  return sendWhatsAppText(to, `${body}\n\n${rows}\nBalas dengan nomor atau ID pilihan.`);
}
export async function sendWhatsAppTemplate(to: string, name: string, language: string, components: unknown[] = []) {
  const code = components.flatMap((component) => {
    if (!component || typeof component !== "object") return [];
    const parameters = (component as JsonObject).parameters;
    return Array.isArray(parameters) ? parameters : [];
  }).map((parameter) => parameter && typeof parameter === "object" ? (parameter as JsonObject).text : undefined).find((value): value is string => typeof value === "string" && value.length > 0);
  return sendWhatsAppText(to, `Kode verifikasi AJRAGAMING: ${code || ""}. Berlaku 5 menit. Jangan bagikan kode ini kepada siapa pun.`);
}
export async function getWahaSession() {
  const { session } = config();
  return request(`/api/sessions/${encodeURIComponent(session)}`);
}
export async function startWahaSession() {
  const { session } = config();
  try { await request(`/api/sessions/${encodeURIComponent(session)}/start`, { method: "POST", body: "{}" }); }
  catch {
    // Create the session if it does not exist yet.
    await request("/api/sessions", { method: "POST", body: JSON.stringify({ name: session, start: true, config: { webhooks: [{ url: process.env.WAHA_WEBHOOK_URL, events: ["message", "session.status"], customHeaders: [{ name: "X-Ajra-Waha-Secret", value: process.env.WAHA_WEBHOOK_SECRET || "" }] }] } }) });
  }
  return getWahaSession();
}
export async function getWahaQr() {
  const { base, key, session } = config();
  const response = await fetch(`${base}/api/${encodeURIComponent(session)}/auth/qr?format=image`, { headers: { "X-Api-Key": key, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(20000) });
  const payload = await response.json().catch(() => ({})) as JsonObject;
  if (!response.ok) throw new Error(typeof payload.message === "string" ? payload.message : `WAHA QR ${response.status}`);
  return payload;
}
export function verifyWahaWebhook(request: Request) {
  const expected = process.env.WAHA_WEBHOOK_SECRET;
  return !!expected && request.headers.get("x-ajra-waha-secret") === expected;
}
