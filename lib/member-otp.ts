import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { normalizeWhatsAppPhone, sendWhatsAppText } from "@/lib/whatsapp-cloud";

export function normalizeMemberPhone(value: string) { return normalizeWhatsAppPhone(value); }
export function makeOtp() { return String(randomInt(0, 1_000_000)).padStart(6, "0"); }
export function hashOtp(phone: string, code: string) {
  const pepper = process.env.MEMBER_OTP_SECRET;
  if (!pepper || pepper.length < 32) throw new Error("MEMBER_OTP_SECRET wajib diisi dengan minimal 32 karakter.");
  return createHash("sha256").update(`${pepper}:${phone}:${code}`).digest("hex");
}
export function verifyOtpHash(phone: string, code: string, expectedHash: string) {
  const supplied = Buffer.from(hashOtp(phone, code), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
export async function deliverMemberOtp(phone: string, code: string) {
  return sendWhatsAppText(phone, `Kode verifikasi AJRAGAMING: ${code}. Berlaku 5 menit. Jangan bagikan kode ini kepada siapa pun.`);
}
