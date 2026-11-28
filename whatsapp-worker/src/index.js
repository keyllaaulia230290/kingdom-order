import 'dotenv/config';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys';
import { createClient } from '@supabase/supabase-js';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { setTimeout as delay } from 'node:timers/promises';

const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceKey) {
  console.error('Isi SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di .env');
  process.exit(1);
}
const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
const pollMs = Math.max(1500, Number(process.env.POLL_INTERVAL_MS || 4000));
const batchSize = Math.min(30, Math.max(1, Number(process.env.BATCH_SIZE || 10)));
const logger = pino({ level: 'silent' });
let sock;
let connected = false;
let stopping = false;
let workerBusy = false;

function normalizeJid(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return `${digits}@s.whatsapp.net`;
}

async function updateEvent(id, patch) {
  const { error } = await db.from('whatsapp_notification_outbox').update(patch).eq('id', id);
  if (error) console.error('Gagal memperbarui outbox:', error.message);
}

async function processQueue() {
  if (!connected || workerBusy || stopping) return;
  workerBusy = true;
  try {
    const { data: rows, error } = await db
      .from('whatsapp_notification_outbox')
      .select('id,recipient,message,attempt_count')
      .in('status', ['pending', 'failed'])
      .order('created_at', { ascending: true })
      .limit(batchSize);
    if (error) throw error;

    for (const row of rows || []) {
      if (!connected || stopping) break;
      // Conditional update prevents two worker instances from claiming the same event.
      const { data: claimed, error: claimError } = await db
        .from('whatsapp_notification_outbox')
        .update({ status: 'sending', attempt_count: Number(row.attempt_count || 0) + 1, last_error: null })
        .eq('id', row.id)
        .in('status', ['pending', 'failed'])
        .select('id');
      if (claimError) throw claimError;
      if (!claimed?.length) continue;

      try {
        const jid = normalizeJid(row.recipient);
        if (!/^\d{10,15}@s\.whatsapp\.net$/.test(jid)) throw new Error('Nomor penerima tidak valid.');
        const result = await sock.sendMessage(jid, { text: row.message });
        await updateEvent(row.id, {
          status: 'sent',
          sent_at: new Date().toISOString(),
          provider_message_id: result?.key?.id || null,
          last_error: null,
        });
        console.log(`Terkirim: ${row.recipient} (${row.id})`);
      } catch (sendError) {
        const message = sendError instanceof Error ? sendError.message : 'Pengiriman gagal';
        await updateEvent(row.id, { status: 'failed', last_error: message });
        console.error(`Gagal kirim ${row.id}:`, message);
      }
    }
  } catch (error) {
    console.error('Queue error:', error instanceof Error ? error.message : error);
  } finally {
    workerBusy = false;
  }
}

async function connectWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState('./auth_info');
  const { version } = await fetchLatestBaileysVersion();
  sock = makeWASocket({
    version,
    auth: state,
    logger,
    browser: Browsers.ubuntu('AJRASTORE'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    getMessage: async () => ({ conversation: '' }),
  });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log('\nScan QR berikut melalui WhatsApp > Perangkat tertaut > Tautkan perangkat:\n');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') {
      connected = true;
      console.log('WhatsApp AJRASTORE tersambung. Worker antrean aktif.');
    }
    if (connection === 'close') {
      connected = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.error('Sesi logout. Hapus folder auth_info hanya jika ingin scan QR ulang.');
        process.exitCode = 1;
        stopping = true;
      } else if (!stopping) {
        console.log('Koneksi terputus. Mencoba sambung ulang...');
        setTimeout(() => connectWhatsApp().catch(console.error), 5000);
      }
    }
  });
}

process.on('SIGINT', () => { stopping = true; console.log('Menghentikan worker...'); process.exit(0); });
process.on('SIGTERM', () => { stopping = true; process.exit(0); });

await connectWhatsApp();
while (!stopping) {
  await processQueue();
  await delay(pollMs);
}
