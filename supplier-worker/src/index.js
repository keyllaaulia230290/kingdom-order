import 'dotenv/config';
import os from 'node:os';
import { createClient } from '@supabase/supabase-js';

const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'JUALANRSS_USERNAME', 'JUALANRSS_PASSWORD'];
for (const name of required) if (!process.env[name]) throw new Error(`Environment ${name} belum diisi.`);
const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
const apiBase = (process.env.JUALANRSS_API_URL || 'https://jualanrss.com').replace(/\/$/, '');
const pollMs = Math.max(5000, Number(process.env.WORKER_POLL_MS || 15000));
const workerId = process.env.WORKER_ID || `ajr-gaming-supplier-${os.hostname()}`;
let token = null; let tokenAt = 0; let busy = false; let stopping = false;

async function auth() {
  if (token && Date.now() - tokenAt < 20 * 60 * 1000) return token;
  const response = await fetch(`${apiBase}/api/v1/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ username: process.env.JUALANRSS_USERNAME, password: process.env.JUALANRSS_PASSWORD }), signal: AbortSignal.timeout(20000) });
  const data = await response.json().catch(() => ({}));
  const receivedToken = data.token || data.data?.token || data.access_token;
  if (!response.ok || !receivedToken) throw new Error(data.message || `JualanRSS login gagal (${response.status})`);
  token = String(receivedToken); tokenAt = Date.now(); return token;
}
async function api(path) {
  const response = await fetch(`${apiBase}${path}`, { headers: { Accept: 'application/json', Authorization: `Bearer ${await auth()}` }, cache: 'no-store', signal: AbortSignal.timeout(20000) });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { token = null; }
  if (!response.ok) throw new Error(data.message || `JualanRSS API ${response.status}`);
  return data;
}
async function heartbeat(status = 'online', currentOrderId = null) {
  const { error } = await db.schema('rss').from('worker_heartbeats').upsert({ worker_id: workerId, status, current_order_id: currentOrderId, last_seen_at: new Date().toISOString(), metadata: { pid: process.pid, host: os.hostname(), mode: 'jualanrss-api-status-poll' } }, { onConflict: 'worker_id' });
  if (error) throw error;
}
function normalizeStatus(value) {
  const status = String(value || '').toLowerCase().replace(/[\s-]+/g, '_');
  if (['completed', 'complete', 'success', 'successful', 'delivered', 'done'].includes(status)) return 'completed';
  if (['processing', 'in_progress', 'running', 'working'].includes(status)) return 'processing';
  if (['queued', 'pending', 'waiting', 'submitted', 'accepted'].includes(status)) return 'queued';
  if (['failed', 'error', 'rejected', 'cancelled', 'canceled'].includes(status)) return 'manual_review';
  return null;
}
async function poll() {
  if (busy || stopping) return; busy = true;
  try {
    const { data: rows, error } = await db.schema('rss').from('supplier_api_submissions')
      .select('id,order_id,supplier_order_id,status').eq('status', 'submitted').not('supplier_order_id', 'is', null)
      .order('submitted_at', { ascending: true }).limit(30);
    if (error) throw error;
    for (const row of rows || []) {
      if (stopping) break;
      try {
        const response = await api(`/api/v1/orders/${encodeURIComponent(String(row.supplier_order_id))}`);
        const supplierOrder = response.order || response.data || response;
        const rawStatus = supplierOrder.status || supplierOrder.orderStatus || response.status;
        const next = normalizeStatus(rawStatus);
        if (!next) {
          await db.schema('rss').from('supplier_logs').insert({ order_id: row.order_id, event_type: 'jualanrss_status_unmapped', response: response });
          continue;
        }
        const { error: orderUpdateError } = await db.schema('rss').from('orders').update({ delivery_status: next, supplier_status: String(rawStatus).toUpperCase(), supplier_error: next === 'manual_review' ? `Supplier status: ${rawStatus}` : null }).eq('id', row.order_id);
        if (orderUpdateError) throw orderUpdateError;
        await db.schema('rss').from('supplier_logs').insert({ order_id: row.order_id, event_type: `jualanrss_status_${next}`, response });
        if (next === 'completed' || next === 'manual_review') {
          await db.schema('rss').from('supplier_api_submissions').update({ status: next === 'completed' ? 'completed' : 'failed', response }).eq('id', row.id).eq('status', 'submitted');
        }
        if (next === 'completed') {
          const { data: order } = await db.schema('rss').from('orders').select('id,transaction_id,product_code,player_name').eq('id', row.order_id).maybeSingle();
          if (order) {
            const { data: tx } = await db.schema('rss').from('transactions').select('order_number,customer_id').eq('id', order.transaction_id).maybeSingle();
            const { data: customer } = tx?.customer_id ? await db.schema('rss').from('customers').select('name,whatsapp').eq('id', tx.customer_id).maybeSingle() : { data: null };
            if (customer?.whatsapp) {
              await db.schema('rss').from('whatsapp_event_outbox').upsert({ order_id: order.id, event_type: 'delivery_completed', recipient: customer.whatsapp, message: `Pesanan AJRAGAMING ${tx?.order_number || ''} untuk paket ${order.product_code} (${order.player_name}) sudah selesai diproses. Terima kasih.`, state: 'PENDING' }, { onConflict: 'order_id,event_type', ignoreDuplicates: true });
            }
          }
        }
        console.log(`[STATUS] order=${row.order_id} supplier=${row.supplier_order_id} status=${rawStatus}`);
      } catch (error) {
        console.error(`[POLL_FAILED] order=${row.order_id}:`, error instanceof Error ? error.message : error);
      }
    }
    await heartbeat('online', null);
  } catch (error) {
    console.error('[WORKER_ERROR]', error instanceof Error ? error.message : error);
    try { await heartbeat('degraded', null); } catch {}
  } finally { busy = false; }
}
console.log(`[WORKER] JualanRSS API status poller online (${pollMs}ms); no browser automation and no automatic order resubmission.`);
await heartbeat('online', null); await poll();
const timer = setInterval(() => void poll(), pollMs);
async function shutdown() { stopping = true; clearInterval(timer); while (busy) await new Promise(r => setTimeout(r, 100)); try { await heartbeat('offline', null); } catch {} process.exit(0); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
