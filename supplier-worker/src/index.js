import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
import crypto from 'node:crypto';
import os from 'node:os';

const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPPLIER_KEY_ENCRYPTION_SECRET'];
for (const name of required) if (!process.env[name]) throw new Error(`Environment ${name} belum diisi.`);
if (!/^[a-f0-9]{64}$/i.test(process.env.SUPPLIER_KEY_ENCRYPTION_SECRET)) throw new Error('SUPPLIER_KEY_ENCRYPTION_SECRET harus 64 karakter hex.');

const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
const redeemUrl = process.env.JUALANRSS_REDEEM_URL || 'https://jualanrss.com/redeem';
const pollMs = Math.max(3000, Number(process.env.WORKER_POLL_MS || 5000));
const headless = process.env.HEADLESS !== 'false';
const workerId = process.env.WORKER_ID || `ajrastore-${os.hostname()}`;
const delay = (ms = 5000) => new Promise(resolve => setTimeout(resolve, ms));

function decryptSupplierKey(value) {
  const parts = String(value || '').split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') throw new Error('Format supplier key tidak valid.');
  const [, iv, tag, encrypted] = parts;
  const decipher = crypto.createDecipheriv('aes-256-gcm', Buffer.from(process.env.SUPPLIER_KEY_ENCRYPTION_SECRET, 'hex'), Buffer.from(iv, 'hex'));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(encrypted, 'hex')), decipher.final()]).toString('utf8');
}

async function heartbeat(status = 'online', currentOrderId = null) {
  const { error } = await db.schema('rss').from('worker_heartbeats').upsert({ worker_id: workerId, status, current_order_id: currentOrderId, last_seen_at: new Date().toISOString(), metadata: { pid: process.pid, host: os.hostname() } }, { onConflict: 'worker_id' });
  if (error) throw error;
}

async function finish(orderId, status, supplierOrderId = null, error = null) {
  const { data, error: rpcError } = await db.schema('rss').rpc('finish_supplier_job', {
    p_order_id: orderId, p_status: status, p_supplier_order_id: supplierOrderId, p_error: error,
  });
  if (rpcError) throw rpcError;
  if (!data?.success) throw new Error(data?.reason || 'Gagal menyimpan status worker.');
}

async function closeRulesPopup(page) {
  const closeCandidates = [
    page.getByRole('button', { name: /close|dismiss/i }),
    page.locator('button[aria-label*="close" i]'),
    page.locator('button[title*="close" i]'),
    page.locator('button').filter({ hasText: /^×$|^✕$|^x$/i }),
  ];
  for (const candidate of closeCandidates) {
    try { if (await candidate.first().isVisible({ timeout: 1000 })) { await candidate.first().click(); return; } } catch {}
  }
  // Fallback for the supplier's icon-only X button in the Delivery Rules modal.
  const clicked = await page.evaluate(() => {
    const heading = [...document.querySelectorAll('h1,h2,h3,div')].find(el => el.textContent?.trim() === 'Delivery Rules');
    const modal = heading?.parentElement?.parentElement?.parentElement || document.body;
    const buttons = [...modal.querySelectorAll('button')];
    const candidates = buttons.map(button => ({ button, rect: button.getBoundingClientRect(), label: `${button.getAttribute('aria-label') || ''} ${button.getAttribute('title') || ''} ${button.textContent || ''}`.trim() }))
      .filter(item => item.rect.width > 0 && item.rect.height > 0)
      .sort((a,b) => (b.rect.right - a.rect.right) || (a.rect.top - b.rect.top));
    const close = candidates.find(item => /close|dismiss|×|✕|^x$/i.test(item.label)) || candidates.find(item => item.rect.top < window.innerHeight * 0.5 && item.rect.right > window.innerWidth * 0.65);
    if (!close) return false;
    close.button.click(); return true;
  });
  if (!clicked) throw new Error('Pop-up Delivery Rules ditemukan tetapi tombol X tidak terdeteksi.');
}

async function visibleTextInputs(page) {
  const selectors = [
    'input[placeholder*="XXXX" i]',
    'input[placeholder*="Paste" i]',
  ];
  const found = [];
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if (await locator.count()) found.push(locator);
  }
  if (found.length === 2) return found;
  const inputs = page.locator('input:visible');
  const count = await inputs.count();
  const fallback = [];
  for (let i = 0; i < count; i++) {
    const el = inputs.nth(i);
    const type = (await el.getAttribute('type')) || 'text';
    if (['text', 'search'].includes(type.toLowerCase())) fallback.push(el);
  }
  if (fallback.length < 2) throw new Error('Kolom Order Key dan Delivery Location tidak ditemukan.');
  return [found[0] || fallback[0], found[1] || fallback[1]];
}

async function redeemOne(browser, job) {
  const orderId = job.order_id;
  await heartbeat('processing', orderId);
  let page;
  let confirmClicked = false;
  try {
    const { data: order, error: orderError } = await db.schema('rss').from('orders')
      .select('id,product_code,player_name,guild,kingdom,x,y,transaction_id')
      .eq('id', orderId).single();
    if (orderError || !order) throw new Error(orderError?.message || 'Data pesanan tidak ditemukan.');

    const { data: reservation, error: reserveError } = await db.schema('rss').rpc('reserve_supplier_key', { p_order_id: orderId });
    if (reserveError) throw reserveError;
    if (!reservation?.success) throw new Error(`Supplier key tidak dapat direservasi: ${reservation?.reason || 'UNKNOWN'}`);
    const key = decryptSupplierKey(reservation.key_ciphertext);
    const delivery = `[${String(order.guild || '').replace(/^\[|\]$/g, '')}]${order.player_name} K:${order.kingdom} X:${order.x} Y:${order.y}`;

    // One new browser page per paid order; the page is always closed in finally.
    const context = await browser.newContext();
    page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(60000);
    await page.goto(redeemUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await delay(5000);
    await closeRulesPopup(page);
    await delay(5000);

    const [keyInput, locationInput] = await visibleTextInputs(page);
    await keyInput.fill(key);
    await delay(5000);
    await locationInput.fill(delivery);
    await delay(5000);

    await page.getByRole('button', { name: /Review\s*&\s*Redeem/i }).click();
    await delay(5000);
    await page.getByRole('button', { name: /Confirm\s*&\s*Redeem/i }).click();
    confirmClicked = true;

    // Never auto-retry an ambiguous submission: check for the supplier success screen.
    const successHeading = page.locator('h3[data-i18n="successTitle"]');
    await successHeading.waitFor({ state: 'visible', timeout: 90000 });
    const successText = await successHeading.innerText();
    if (!/Order placed!/i.test(successText)) throw new Error('Halaman sukses belum mengonfirmasi Order placed!.');
    const successContainer = successHeading.locator('xpath=..');
    const successBody = await successContainer.innerText().catch(() => successHeading.locator('xpath=../..').innerText());
    const number = successBody.match(/Order number\s*#?\s*([A-Z0-9-]+)/i)?.[1] || null;
    await finish(orderId, 'submitted', number ? `#${number}` : 'ORDER_PLACED', null);
    console.log(`[OK] ${orderId} => ${number ? `#${number}` : 'Order placed'}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    try {
      if (!confirmClicked) {
        const { data: released, error: releaseError } = await db.schema('rss').rpc('release_supplier_reservation', {
          p_order_id: orderId, p_reason: message.slice(0, 1200),
        });
        if (releaseError) throw releaseError;
        if (!released?.success) throw new Error(released?.reason || 'Gagal melepas reservasi key.');
        console.warn(`[REQUEUED] ${orderId}: gagal sebelum Confirm & Redeem; kuota dikembalikan.`);
      } else {
        await finish(orderId, 'manual_review', null,
          `Hasil redeem belum dapat dipastikan; jangan retry otomatis. ${message}`.slice(0, 1500));
      }
    } catch (finishError) { console.error('[FATAL] Gagal mencatat status worker:', finishError); }
    console.error(`[MANUAL_REVIEW] ${orderId}: ${message}`);
  } finally {
    try { await heartbeat('online', null); } catch (heartbeatError) { console.error('[HEARTBEAT_ERROR]', heartbeatError); }
    if (page) {
      try { await page.context().close(); } catch {}
    }
  }
}

async function main() {
  const browser = await chromium.launch({ headless, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  console.log(`[WORKER] Online (${workerId}). Poll ${pollMs}ms; target ${redeemUrl}`);
  await heartbeat('online', null);
  const heartbeatTimer = setInterval(() => heartbeat('online', null).catch((error) => console.error('[HEARTBEAT_ERROR]', error)), 30000);
  let stopping = false;
  const stop = async () => { stopping = true; clearInterval(heartbeatTimer); try { await heartbeat('offline', null); } catch {} try { await browser.close(); } catch {} process.exit(0); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  while (!stopping) {
    try {
      const { data: jobs, error } = await db.schema('rss').rpc('claim_supplier_job');
      if (error) throw error;
      const job = Array.isArray(jobs) ? jobs[0] : jobs;
      if (job?.order_id) await redeemOne(browser, job);
      else await delay(pollMs);
    } catch (error) {
      console.error('[POLL_ERROR]', error instanceof Error ? error.message : error);
      await delay(pollMs);
    }
  }
}

main().catch(error => { console.error(error); process.exit(1); });
