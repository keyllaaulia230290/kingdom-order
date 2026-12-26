const suppliers = Object.freeze({ fast: "winkyshop", slow: "oldcat" });

/** @typedef {{ raw: string, player: string, guild: string, kingdom: number, x: number, y: number }} ParsedGameTarget */

/** @param {unknown} input @returns {ParsedGameTarget | null} */
export function parseGameTarget(input) {
  if (typeof input !== "string") return null;
  const raw = input.trim();
  if (raw.length < 12 || raw.length > 240) return null;
  const coords = /(?:^|\s)K:(\d{1,4})\s+X:(\d{1,3})\s+Y:(\d{1,4})\s*$/i.exec(raw);
  if (!coords || coords.index < 1) return null;
  const identity = raw.slice(0, coords.index).trim();
  const guildMatch = /^\[([^\]]{1,30})\]\s*(.+)$/.exec(identity);
  if (!guildMatch) return null;
  const player = guildMatch[2].trim();
  const kingdom = Number(coords[1]);
  const x = Number(coords[2]);
  const y = Number(coords[3]);
  if (!player || player.length > 100 || kingdom < 1 || kingdom > 1900 || x > 511 || y > 1023) return null;
  return { raw, player, guild: `[${guildMatch[1].trim()}]`, kingdom, x, y };
}

/** @param {"fast" | "slow"} service */
export function supplierFor(service) {
  return suppliers[service];
}

/** @param {"fast" | "slow"} service @param {number} price @param {number | null} pairedPrice */
export function isServicePriceOrder(service, price, pairedPrice) {
  if (pairedPrice === null) return true;
  return service === "fast" ? price > pairedPrice : price < pairedPrice;
}

/**
 * @param {{ subtotal: number, isMember: boolean, memberBalance: number, promoDiscountRaw?: number }} input
 * @returns {{ memberDiscount: number, promoDiscount: number, discount: number, tax: number, total: number, isPlatinum: boolean }}
 */
export function calculateRssTotals({ subtotal, isMember, memberBalance, promoDiscountRaw = 0 }) {
  const isPlatinum = Boolean(isMember && memberBalance >= 250_000);
  const memberDiscount = isPlatinum ? Math.round(subtotal * 15 / 100) : 0;
  const promoDiscount = Math.max(0, Math.min(subtotal - memberDiscount, Math.round(promoDiscountRaw)));
  const discount = memberDiscount + promoDiscount;
  const tax = Math.round(subtotal * 0.02);
  return { memberDiscount, promoDiscount, discount, tax, total: subtotal - discount + tax, isPlatinum };
}
