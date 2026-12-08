import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const wahaBase = process.env.WAHA_BASE_URL?.replace(/\/$/, '');
const wahaKey = process.env.WAHA_API_KEY;
const session = process.env.WAHA_SESSION || 'default';
const pollMs = Math.max(1500, Number(process.env.POLL_INTERVAL_MS || 4000));
const batchSize = Math.min(30, Math.max(1, Number(process.env.BATCH_SIZE || 10)));
if (!supabaseUrl || !serviceKey || !wahaBase || !wahaKey) {
  console.error('Required ENV: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, WAHA_BASE_URL, WAHA_API_KEY'); process.exit(1);
}
const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
let stopping = false, busy = false, rssBusy = false;
function normalizePhone(value) { let d = String(value || '').replace(/\D/g, ''); if (d.startsWith('0')) d = `62${d.slice(1)}`; if (d.startsWith('8')) d = `62${d}`; if (!/^\d{10,15}$/.test(d)) throw new Error('Invalid recipient phone'); return d; }
async function sendText(to, text) {
  const response = await fetch(`${wahaBase}/api/sendText`, { method: 'POST', headers: { 'X-Api-Key': wahaKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ session, chatId: `${normalizePhone(to)}@c.us`, text }), signal: AbortSignal.timeout(20000) });
  const result = await response.json().catch(() => ({})); if (!response.ok) throw new Error(result.message || `WAHA API ${response.status}`); return result.id || result;
}
async function processTable(schema, table, stateField, pending, sending, sent, failed, attemptField) {
  const client = schema === 'rss' ? db.schema('rss') : db;
  const { data: rows, error } = await client.from(table).select(`id,recipient,message,${attemptField}`).eq(stateField, pending).order('created_at', { ascending: true }).limit(batchSize);
  if (error) throw error;
  for (const row of rows || []) {
    if (stopping) break;
    const { data: claimed, error: claimError } = await client.from(table).update({ [stateField]: sending, [attemptField]: Number(row[attemptField] || 0) + 1, last_error: null }).eq('id', row.id).eq(stateField, pending).select('id').maybeSingle();
    if (claimError) throw claimError; if (!claimed) continue;
    try { await sendText(row.recipient, row.message); await client.from(table).update({ [stateField]: sent, sent_at: new Date().toISOString(), last_error: null }).eq('id', row.id); console.log(`[SENT] ${table} ${row.id}`); }
    catch (e) { const message = e instanceof Error ? e.message : 'WAHA send failed'; await client.from(table).update({ [stateField]: failed, last_error: message }).eq('id', row.id); console.error(`[FAILED] ${table} ${row.id}: ${message}`); }
  }
}
async function run(table, stateField, pending, sending, sent, failed, attemptField, flag) {
  if (flag === 'normal' ? busy : rssBusy) return;
  if (flag === 'normal') busy = true; else rssBusy = true;
  try { await processTable(flag === 'normal' ? 'public' : 'rss', table, stateField, pending, sending, sent, failed, attemptField); }
  catch (e) { console.error('[QUEUE_ERROR]', e instanceof Error ? e.message : e); }
  finally { if (flag === 'normal') busy = false; else rssBusy = false; }
}

async function processBotNotifications() {
  const { data: rows, error } = await db.from('bot_notification_log')
    .select('id,recipient,message,attempt_count')
    .eq('status', 'pending').order('created_at', { ascending: true }).limit(batchSize);
  if (error) throw error;
  for (const row of rows || []) {
    if (stopping) break;
    const { data: claimed, error: claimError } = await db.from('bot_notification_log')
      .update({ status: 'sending', attempt_count: Number(row.attempt_count || 0) + 1, error: null })
      .eq('id', row.id).eq('status', 'pending').select('id').maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) continue;
    try {
      await sendText(row.recipient, row.message || '');
      await db.from('bot_notification_log').update({ status: 'sent', sent_at: new Date().toISOString(), error: null }).eq('id', row.id);
      console.log(`[SENT] bot_notification_log ${row.id}`);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'WAHA send failed';
      await db.from('bot_notification_log').update({ status: 'failed', error: message }).eq('id', row.id);
      console.error(`[FAILED] bot_notification_log ${row.id}: ${message}`);
    }
  }
}

console.log(`[WORKER] AJRAGAMING WAHA sender online; session=${session}; polling ${pollMs}ms`);
const tick = () => { void run('whatsapp_notification_outbox','status','pending','sending','sent','failed','attempt_count','normal'); void run('whatsapp_event_outbox','state','PENDING','SENDING','SENT','FAILED','attempts','rss'); };
tick(); void processBotNotifications().catch(e => console.error('[BOT_NOTIFICATION_QUEUE_ERROR]', e instanceof Error ? e.message : e)); const timer = setInterval(() => { tick(); void processBotNotifications().catch(e => console.error('[BOT_NOTIFICATION_QUEUE_ERROR]', e instanceof Error ? e.message : e)); }, pollMs);
async function shutdown() { stopping = true; clearInterval(timer); while (busy || rssBusy) await new Promise(r => setTimeout(r, 100)); process.exit(0); }
process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
