import { createHmac, timingSafeEqual } from "node:crypto";

const COOKIE = "ajra_admin_session";
const MAX_AGE = 60 * 60 * 8;
function secret() { return process.env.AJRA_ADMIN_API_TOKEN || ""; }
function signature(payload: string) { return createHmac("sha256", secret()).update(payload).digest("hex"); }
export function createAdminSession() { const payload = `${Date.now() + MAX_AGE * 1000}`; return `${payload}.${signature(payload)}`; }
export function verifyAdminSession(request: Request) {
  const key = secret(); if (!key) return false;
  const cookie = request.headers.get("cookie") || "";
  const value = cookie.split(";").map(v => v.trim()).find(v => v.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!value) return false;
  const [expires, supplied] = value.split("."); if (!expires || !supplied || !/^\d+$/.test(expires) || Number(expires) < Date.now()) return false;
  const expected = signature(expires); const a = Buffer.from(supplied); const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
export const ADMIN_SESSION_COOKIE = COOKIE;
export const ADMIN_SESSION_MAX_AGE = MAX_AGE;
