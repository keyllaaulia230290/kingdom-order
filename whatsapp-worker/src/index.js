import 'dotenv/config';
import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState as loadMultiFileAuthState,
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


function normalizePhone(value) { const digits=String(value||'').replace(/\D/g,''); return digits.startsWith('0')?`62${digits.slice(1)}`:digits; }
function botMessage(bot, customer, days) {
  const date=(v)=>v?new Date(v).toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'}):'-';
  if(days<=0) return `🤖 *DATA BOT AJRASTORE*\n\n🤖 Nama Bot : ${bot.nickname||'-'}\n👤 Customer : ${customer.name}\n🆔 IGG ID : ${bot.bot_code||'-'}\n📦 Package : ${bot.package||'-'}\n📅 Expired : ${date(bot.expired_at)}\n\n🔴 *EXPIRED*\n⏳ Sisa Masa Aktif : Sudah Expired\n\n📞 *BOT SUDAH EXPIRED*\nSilakan hubungi Admin untuk perpanjangan.\n👉 https://wa.me/6285885385659`;
  return `🤖 *DATA BOT AJRASTORE*\n\n🤖 Nama Bot : ${bot.nickname||'-'}\n👤 Customer : ${customer.name}\n🆔 IGG ID : ${bot.bot_code||'-'}\n📦 Package : ${bot.package||'-'}\n📅 Expired : ${date(bot.expired_at)}\n\n🟢 *ACTIVE*\n⏳ Sisa Masa Aktif : ${days} Hari`;
}
async function handleBotCommand(message, sender) {
  const text=String(message||'').trim(); const match=text.match(/^#(find|list)\s+(.+)$/i); if(!match) return false;
  const cmd=match[1].toLowerCase(), query=match[2].trim();
  const {data:customers,error}=await db.from('bot_customers').select('id,name,phone'); if(error) throw error;
  const customer=customers.find(c=>normalizePhone(c.phone)===normalizePhone(sender));
  if(!customer){ await sock.sendMessage(`${sender}@s.whatsapp.net`,{text:'Nomor WhatsApp ini belum terverifikasi sebagai customer AJRASTORE. Hubungi admin untuk bantuan.'}); return true; }
  let requestQuery=query;
  if(cmd==='list' && query.toLowerCase()!==String(customer.name||'').toLowerCase()) { await sock.sendMessage(`${sender}@s.whatsapp.net`,{text:'Perintah #list hanya dapat digunakan untuk data akun milik nomor WhatsApp terverifikasi.'}); return true; }
  let botsQuery=db.from('bot_accounts').select('id,customer_id,nickname,bot_code,package,started_at,expired_at,status').eq('customer_id',customer.id);
  let bots=[];
  if(cmd==='find') { const safe=requestQuery.replace(/[%,()]/g,' ').trim(); const [byCode,byName]=await Promise.all([botsQuery.ilike('bot_code',`%${safe}%`),db.from('bot_accounts').select('id,customer_id,nickname,bot_code,package,started_at,expired_at,status').eq('customer_id',customer.id).ilike('nickname',`%${safe}%`)]); if(byCode.error) throw byCode.error; if(byName.error) throw byName.error; bots=Array.from(new Map([...(byCode.data||[]),...(byName.data||[])].map(b=>[b.id,b])).values()).slice(0,50); } else { const result=await botsQuery.order('created_at',{ascending:false}).limit(50); if(result.error) throw result.error; bots=result.data||[]; }
  if(!bots?.length){await sock.sendMessage(`${sender}@s.whatsapp.net`,{text:'Data not found.'});return true;}
  const messages=bots.map(bot=>{const days=Math.ceil((new Date(bot.expired_at).getTime()-Date.now())/86400000);return botMessage(bot,customer,days);});
  await sock.sendMessage(`${sender}@s.whatsapp.net`,{text:messages.join('\n\n━━━━━━━━━━━━━━\n\n')}); return true;
}
async function scheduleBotReminders() {
  const now=new Date(); const today=new Date(now); today.setHours(0,0,0,0); const end=new Date(today); end.setDate(end.getDate()+1);
  const {data:bots,error}=await db.from('bot_accounts').select('id,customer_id,nickname,bot_code,package,started_at,expired_at,status').not('expired_at','is',null).gte('expired_at',new Date(today.getTime()-86400000).toISOString()).lt('expired_at',new Date(today.getTime()+8*86400000).toISOString()).limit(300);
  if(error) throw error;
  for(const bot of bots||[]) {
    const {data:customer}=await db.from('bot_customers').select('id,name,phone').eq('id',bot.customer_id).maybeSingle(); if(!customer?.phone) continue;
    const days=Math.ceil((new Date(bot.expired_at).getTime()-now.getTime())/86400000);
    const stage=days<=0?'EXPIRED':days===1?'H1':days===3?'H3':days===7?'H7':null; if(!stage) continue;
    const recipient=normalizePhone(customer.phone); if(!/^62\d{8,13}$/.test(recipient)) continue;
    const date=(v)=>new Date(v).toLocaleDateString('id-ID',{day:'2-digit',month:'long',year:'numeric'}); const message=`⚠️ *PENGINGAT MASA AKTIF BOT AJRASTORE*\n\nHalo Kak ${customer.name}!\n🤖 Bot: ${bot.nickname}\n🆔 IGG ID: ${bot.bot_code}\n📦 Paket: ${bot.package}\n📅 Expired: ${date(bot.expired_at)}\n⏳ ${days<=0?'Masa aktif telah berakhir.':`Sisa masa aktif ${days} hari.`}\n\nUntuk perpanjangan hubungi Admin: https://wa.me/6285885385659`; const {error:insertError}=await db.from('bot_notification_log').upsert({bot_account_id:bot.id,event_key:stage,recipient,message,status:'pending',error:null},{onConflict:'bot_account_id,event_key',ignoreDuplicates:true}); if(insertError) console.error('Reminder log:',insertError.message);
  }
  const {data:pending,error:pendingError}=await db.from('bot_notification_log').select('id,bot_account_id,event_key,recipient,message,status').in('status',['pending','failed']).limit(30); if(pendingError) throw pendingError;
  for(const event of pending||[]) {
    if(!event.message || !event.recipient) continue;
    try { await db.from('bot_notification_log').update({status:'pending',error:null}).eq('id',event.id); const jid=`${normalizePhone(event.recipient)}@s.whatsapp.net`; if(!/^62\d{8,13}@s\.whatsapp\.net$/.test(jid)) throw new Error('Nomor penerima tidak valid'); const sent=await sock.sendMessage(jid,{text:event.message}); await db.from('bot_notification_log').update({status:'sent',sent_at:new Date().toISOString(),error:null}).eq('id',event.id); console.log('Bot notification sent',event.event_key,sent?.key?.id||''); }
    catch(err){await db.from('bot_notification_log').update({status:'failed',error:err instanceof Error?err.message:'send failed'}).eq('id',event.id);}
  }
}
async function handleIncomingMessages(upsert) {
  if(upsert.type!=='notify') return;
  for(const item of upsert.messages||[]) {
    if(item.key.fromMe || item.key.remoteJid?.endsWith('@g.us')) continue;
    const body=item.message?.conversation || item.message?.extendedTextMessage?.text || '';
    if(!/^#(find|list)\s+/i.test(body)) continue;
    const sender=String(item.key.remoteJid||'').replace(/@s\.whatsapp\.net$/,'');
    try { await handleBotCommand(body,sender); } catch(err) { console.error('Bot command error:',err); await sock.sendMessage(item.key.remoteJid,{text:'Terjadi kendala saat mencari data bot. Silakan hubungi admin AJRASTORE.'}); }
  }
}

async function connectWhatsApp() {
  const { state, saveCreds } = await loadMultiFileAuthState('./auth_info');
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
  sock.ev.on('messages.upsert', handleIncomingMessages);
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
let lastReminderScan=0;
while (!stopping) {
  await processQueue();
  if (connected && Date.now()-lastReminderScan > 5*60*1000) { lastReminderScan=Date.now(); await scheduleBotReminders().catch((e)=>console.error('Reminder scheduler:',e.message)); }
  await delay(pollMs);
}
