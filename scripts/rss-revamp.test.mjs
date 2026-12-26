import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { calculateRssTotals, isServicePriceOrder, parseGameTarget, supplierFor } from "../lib/rss-rules.mjs";

const migration = await readFile(new URL("../supabase/014_rss_fast_slow_winkyshop.sql", import.meta.url), "utf8");
const oldcatWorker = await readFile(new URL("../supplier/oldcat/src/worker.js", import.meta.url), "utf8");
const winkyBrowser = await readFile(new URL("../supplier/winkyshop/src/browser.js", import.meta.url), "utf8");
const winkyWorker = await readFile(new URL("../supplier/winkyshop/src/worker.js", import.meta.url), "utf8");
const kipayWebhook = await readFile(new URL("../app/api/webhooks/kipay/route.ts", import.meta.url), "utf8");

test("Game Information accepts Kingdom endpoints and rejects values outside 1–1900", () => {
  assert.equal(parseGameTarget("[Ajr]Ajragaming K:1 X:0 Y:0")?.kingdom, 1);
  assert.equal(parseGameTarget("[Ajr]Ajragaming K:1900 X:511 Y:1023")?.kingdom, 1900);
  assert.equal(parseGameTarget("[Ajr]Ajragaming K:0 X:1 Y:1"), null);
  assert.equal(parseGameTarget("[Ajr]Ajragaming K:1901 X:1 Y:1"), null);
  assert.equal(parseGameTarget("Ajragaming K:1900 X:1 Y:1"), null);
  assert.equal(parseGameTarget("[Ajr]Ajragaming K:1900 X:512 Y:1"), null);
});

test("service routing is fixed and independent", () => {
  assert.equal(supplierFor("fast"), "winkyshop");
  assert.equal(supplierFor("slow"), "oldcat");
  assert.notEqual(supplierFor("fast"), supplierFor("slow"));
  assert.equal(isServicePriceOrder("fast", 121_000, 120_000), true);
  assert.equal(isServicePriceOrder("slow", 110_000, 120_000), true);
  assert.equal(isServicePriceOrder("fast", 120_000, 120_000), false);
  assert.equal(isServicePriceOrder("slow", 120_000, 120_000), false);
});

test("price, member discount, promo cap, and tax use database-supplied subtotal", () => {
  const fast = calculateRssTotals({ subtotal: 120_000, isMember: false, memberBalance: 0, promoDiscountRaw: 20_000 });
  const slow = calculateRssTotals({ subtotal: 100_000, isMember: false, memberBalance: 0 });
  assert.equal(fast.total, 102_400);
  assert.equal(slow.total, 102_000);
  const member = calculateRssTotals({ subtotal: 100_000, isMember: true, memberBalance: 250_000, promoDiscountRaw: 90_000 });
  assert.equal(member.memberDiscount, 15_000);
  assert.equal(member.promoDiscount, 85_000);
  assert.equal(member.total, 2_000);
  assert.equal(calculateRssTotals({ subtotal: 100_000, isMember: true, memberBalance: 249_999 }).memberDiscount, 0);
});

test("maintenance, voucher claim, retries, and payment routing are supplier-specific and atomic", () => {
  assert.match(migration, /supplier='winkyshop' and is_active and not maintenance_mode/);
  assert.match(migration, /supplier='oldcat' and is_active and not maintenance_mode/);
  assert.match(migration, /status='reserved',reserved_order_id=o\.id/);
  assert.match(migration, /for update skip locked/);
  assert.match(migration, /supplier_attempt_count<3/);
  assert.match(migration, /now\(\)\+interval '30 seconds'/);
  assert.match(migration, /supplier='winkyshop' and ord\.delivery_status='queued'/);
  assert.match(migration, /supplier='oldcat' and ord\.delivery_status='queued'/);
  assert.match(kipayWebhook, /rpc\("confirm_transaction_paid"/);
});

test("supplier browser submits once and worker loops after a per-order error", () => {
  assert.equal((winkyBrowser.match(/await submit\.click\(\)/g) || []).length, 1);
  assert.match(winkyBrowser, /Order Dispatched/);
  assert.match(winkyWorker, /while \(!stopping\)/);
  assert.match(winkyWorker, /p_release_voucher: !redeemClicked/);
  assert.match(oldcatWorker, /while \(!stopping\)/);
  assert.match(oldcatWorker, /Worker loop error; continuing after delay/);
  assert.match(migration, /supplier_order_id is not null/);
  assert.match(migration, /status='manual_review'/);
});
