import { createHmac, timingSafeEqual } from "node:crypto";

const API_BASE = (process.env.KIPAY_BASE_URL || "https://api.kipay.biz.id").replace(/\/$/, "");

export function getKipayConfig() {
  const apiKey = process.env.KIPAY_API_KEY;
  if (!apiKey) throw new Error("Konfigurasi KiPay belum lengkap. Isi KIPAY_API_KEY di environment server.");
  return { apiKey, baseUrl: API_BASE };
}

export type KipayTransaction = {
  trx_id: string;
  requested_amount?: number;
  amount: number;
  status: string;
  expires_at?: string | null;
  matched_at?: string | null;
  qr_payload?: string | null;
  note?: string | null;
};

export async function createKipayTransaction(amount: number, note: string) {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error("Nominal QRIS tidak valid.");
  const { apiKey, baseUrl } = getKipayConfig();
  const response = await fetch(`${baseUrl}/api/pay/${encodeURIComponent(apiKey)}/transactions`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ amount, note: note.slice(0, 160) }),
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.trx_id || !Number.isFinite(Number(data.amount))) {
    throw new Error(data?.error || data?.message || `KiPay gagal membuat QRIS (HTTP ${response.status}).`);
  }
  return data as KipayTransaction & { fee_amount?: number; cancel_token?: string };
}

export async function getKipayTransaction(trxId: string) {
  if (!/^(SBX|QRIS)-[A-Za-z0-9-]{6,80}$/.test(trxId)) throw new Error("ID transaksi KiPay tidak valid.");
  const { apiKey, baseUrl } = getKipayConfig();
  const response = await fetch(`${baseUrl}/api/pay/${encodeURIComponent(apiKey)}/transactions/${encodeURIComponent(trxId)}`, {
    headers: { Accept: "application/json" }, cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.trx_id) throw new Error(data?.error || `KiPay gagal membaca transaksi (HTTP ${response.status}).`);
  return data as KipayTransaction;
}

export function isKipayTransactionId(value: string) {
  return /^(SBX|QRIS)-[A-Za-z0-9-]{6,80}$/.test(value);
}

export function mapKipayStatus(status: unknown): "paid" | "expired" | "cancelled" | "pending" {
  const value = String(status || "pending").toLowerCase();
  if (["paid", "success", "settlement", "completed"].includes(value)) return "paid";
  if (value === "expired") return "expired";
  if (value === "cancelled" || value === "canceled") return "cancelled";
  return "pending";
}

export function verifyKipayWebhook(rawBody: Buffer, headers: Headers) {
  const secret = process.env.KIPAY_WEBHOOK_SECRET;
  const timestamp = headers.get("x-webhook-timestamp") || "";
  const deliveryId = headers.get("x-webhook-delivery") || "";
  const signature = headers.get("x-webhook-signature") || "";
  if (!secret || !timestamp || !deliveryId || !signature) return false;
  const timestampMs = Date.parse(timestamp);
  if (!Number.isFinite(timestampMs) || Math.abs(Date.now() - timestampMs) > 5 * 60 * 1000) return false;
  const expected = `sha256=${createHmac("sha256", secret).update(`${timestamp}.${deliveryId}.${rawBody.toString("utf8")}`).digest("hex")}`;
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function kipayQrPath(trxId: string) {
  return `/api/kipay/qr/${encodeURIComponent(trxId)}`;
}
