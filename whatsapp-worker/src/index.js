import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState as loadMultiFileAuthState,
  fetchLatestBaileysVersion,
} from "@whiskeysockets/baileys";
import P from "pino";
import QRCode from "qrcode";
import { mkdir } from "node:fs/promises";

const {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  BAILEYS_WEBHOOK_URL,
  BAILEYS_WEBHOOK_SECRET,
} = process.env;
const authDir = process.env.BAILEYS_AUTH_DIR || "./auth_info";
const pollMs = Math.max(1500, Number(process.env.POLL_INTERVAL_MS || 4000));
const batchSize = Math.min(
  30,
  Math.max(1, Number(process.env.BATCH_SIZE || 10)),
);
if (
  !SUPABASE_URL ||
  !SUPABASE_SERVICE_ROLE_KEY ||
  !BAILEYS_WEBHOOK_URL ||
  !BAILEYS_WEBHOOK_SECRET
) {
  console.error(
    "Required ENV: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BAILEYS_WEBHOOK_URL, BAILEYS_WEBHOOK_SECRET",
  );
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
let sock = null,
  status = "CLOSED",
  qrDataUrl = null,
  connectedPhone = null,
  starting = false,
  stopping = false;
const logger = P({ level: process.env.LOG_LEVEL || "warn" });
async function persistWorkerState() {
  try {
    const { error } = await db.from("whatsapp_worker_state").upsert({ id: "main", status, qr_data_url: qrDataUrl, connected_phone: connectedPhone, updated_at: new Date().toISOString() });
    if (error) throw error;
  } catch (e) { console.error("[WORKER_STATE]", e.message); }
}
function phone(value) {
  let d = String(value || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = `62${d.slice(1)}`;
  if (d.startsWith("8")) d = `62${d}`;
  if (!/^\d{10,15}$/.test(d)) throw new Error("Invalid recipient phone");
  return d;
}
async function startSocket() {
  if (
    starting ||
    (sock && ["CONNECTING", "SCAN_QR_CODE", "WORKING"].includes(status))
  )
    return;
  starting = true;
  status = "CONNECTING";
  qrDataUrl = null;
  void persistWorkerState();
  try {
    await mkdir(authDir, { recursive: true });
    const { state, saveCreds } = await loadMultiFileAuthState(authDir);
    const { version } = await fetchLatestBaileysVersion();
    const next = makeWASocket({
      version,
      auth: state,
      logger,
      printQRInTerminal: false,
      browser: ["AJRAGAMING", "Chrome", "1.0.0"],
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    sock = next;
    next.ev.on("creds.update", saveCreds);
    next.ev.on("connection.update", async (u) => {
      if (u.qr) {
        qrDataUrl = await QRCode.toDataURL(u.qr);
        status = "SCAN_QR_CODE";
        void persistWorkerState();
        try {
          console.log(
            "[BAILEYS] Scan QR berikut dengan WhatsApp Linked Devices:",
          );
          console.log(
            await QRCode.toString(u.qr, {
              type: "terminal",
              small: true,
              errorCorrectionLevel: "L",
              margin: 1,
            }),
          );
        } catch (qrError) {
          console.error(
            "[BAILEYS] Gagal menampilkan QR terminal:",
            qrError instanceof Error ? qrError.message : String(qrError),
          );
        }
      }
      if (u.connection === "open") {
        status = "WORKING";
        qrDataUrl = null;
        connectedPhone = next.user?.id?.split(":")[0] || null;
        void persistWorkerState();
        console.log("[BAILEYS] connected");
      }
      if (u.connection === "close") {
        status = "CLOSED";
        connectedPhone = null;
        sock = null;
        const code = u.lastDisconnect?.error?.output?.statusCode;
        if (!stopping && code !== DisconnectReason.loggedOut)
          setTimeout(() => void startSocket(), 5000);
        if (code === DisconnectReason.loggedOut)
          console.error(
            "[BAILEYS] logged out; remove/re-pair only after admin approval",
          );
      }
    });
    next.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;
      for (const m of messages || []) {
        try {
          const key = m?.key || {};
          const jid = String(key.remoteJid || "");
          if (
            !m?.message ||
            key.fromMe ||
            jid.endsWith("@g.us") ||
            jid === "status@broadcast"
          )
            continue;

          // Baileys may expose a phone-number JID alongside a LID. Never
          // fabricate a phone number from the opaque @lid identifier.
          const alternateJid = String(
            key.remoteJidAlt || key.participantAlt || "",
          );
          const phoneJid = jid.endsWith("@s.whatsapp.net")
            ? jid
            : alternateJid.endsWith("@s.whatsapp.net")
              ? alternateJid
              : "";
          if (!phoneJid) {
            console.warn(
              "[INBOUND_SKIP] Cannot map WhatsApp LID to phone JID",
              {
                messageId: key.id || null,
                remoteJidSuffix: jid.split("@").pop() || "unknown",
              },
            );
            continue;
          }

          const raw = phoneJid.split("@")[0];
          const message = m.message;
          const body =
            message.conversation ||
            message.extendedTextMessage?.text ||
            message.imageMessage?.caption ||
            message.videoMessage?.caption ||
            message.documentMessage?.caption ||
            message.buttonsResponseMessage?.selectedButtonId ||
            message.templateButtonReplyMessage?.selectedId ||
            message.listResponseMessage?.singleSelectReply?.selectedRowId ||
            "";
          const payload = {
            event: "message",
            payload: {
              id: key.id,
              from: `${raw}@c.us`,
              fromMe: false,
              type: message.imageMessage
                ? "image"
                : message.videoMessage
                  ? "video"
                  : message.documentMessage
                    ? "document"
                    : "chat",
              body,
              text: body,
              pushName: m.pushName || "",
              _data: m,
            },
          };
          const response = await fetch(BAILEYS_WEBHOOK_URL, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-ajra-baileys-secret": BAILEYS_WEBHOOK_SECRET,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(15000),
          });
          if (!response.ok) {
            const responseText = (await response.text()).slice(0, 500);
            console.error(
              "[INBOUND_FORWARD] webhook rejected message",
              response.status,
              responseText,
            );
          }
        } catch (e) {
          console.error(
            "[INBOUND_MESSAGE_ERROR]",
            e instanceof Error ? e.message : String(e),
          );
        }
      }
    });
  } catch (e) {
    status = "FAILED";
    sock = null;
    void persistWorkerState();
    console.error("[BAILEYS_START]", e);
    if (!stopping) {
      setTimeout(() => {
        if (!stopping && status === "FAILED") void startSocket();
      }, 10000).unref();
    }
  } finally {
    starting = false;
  }
}
async function sendText(to, text) {
  if (status !== "WORKING" || !sock)
    throw new Error("WhatsApp belum terhubung (status " + status + ")");
  return sock.sendMessage(`${phone(to)}@s.whatsapp.net`, {
    text: String(text || ""),
  });
}
async function processTable(
  schema,
  table,
  stateField,
  pending,
  sending,
  sent,
  failed,
  attemptField,
) {
  const client = schema === "rss" ? db.schema("rss") : db;
  const { data: rows, error } = await client
    .from(table)
    .select(`id,recipient,message,${attemptField}`)
    .eq(stateField, pending)
    .order("created_at", { ascending: true })
    .limit(batchSize);
  if (error) throw error;
  for (const row of rows || []) {
    const { data: claimed, error: ce } = await client
      .from(table)
      .update({
        [stateField]: sending,
        [attemptField]: Number(row[attemptField] || 0) + 1,
        last_error: null,
      })
      .eq("id", row.id)
      .eq(stateField, pending)
      .select("id")
      .maybeSingle();
    if (ce) throw ce;
    if (!claimed) continue;
    try {
      await sendText(row.recipient, row.message);
      await client
        .from(table)
        .update({
          [stateField]: sent,
          sent_at: new Date().toISOString(),
          last_error: null,
        })
        .eq("id", row.id);
    } catch (e) {
      await client
        .from(table)
        .update({
          [stateField]: failed,
          last_error: e.message || "Baileys send failed",
        })
        .eq("id", row.id);
    }
  }
}
async function processBotNotifications() {
  const { data: rows, error } = await db
    .from("bot_notification_log")
    .select("id,recipient,message,attempt_count")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(batchSize);
  if (error) throw error;
  for (const row of rows || []) {
    const { data: claimed, error: ce } = await db
      .from("bot_notification_log")
      .update({
        status: "sending",
        attempt_count: Number(row.attempt_count || 0) + 1,
        error: null,
      })
      .eq("id", row.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (ce) throw ce;
    if (!claimed) continue;
    try {
      await sendText(row.recipient, row.message || "");
      await db
        .from("bot_notification_log")
        .update({
          status: "sent",
          sent_at: new Date().toISOString(),
          error: null,
        })
        .eq("id", row.id);
    } catch (e) {
      await db
        .from("bot_notification_log")
        .update({ status: "failed", error: e.message || "Baileys send failed" })
        .eq("id", row.id);
    }
  }
}
async function processMessageOutbox() {
  const now = new Date().toISOString();
  const { data: rows, error } = await db.from("whatsapp_message_outbox").select("id,recipient,message,attempt_count").eq("status", "pending").lte("available_at", now).order("created_at", { ascending: true }).limit(batchSize);
  if (error) throw error;
  for (const row of rows || []) {
    const attempt = Number(row.attempt_count || 0) + 1;
    const { data: claimed, error: claimError } = await db.from("whatsapp_message_outbox").update({ status: "sending", attempt_count: attempt, last_error: null }).eq("id", row.id).eq("status", "pending").select("id").maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) continue;
    try {
      await sendText(row.recipient, row.message || "");
      await db.from("whatsapp_message_outbox").update({ status: "sent", sent_at: new Date().toISOString(), last_error: null }).eq("id", row.id);
    } catch (e) {
      const terminal = attempt >= 5;
      const delaySeconds = Math.min(1800, 30 * (2 ** (attempt - 1)));
      await db.from("whatsapp_message_outbox").update({ status: terminal ? "failed" : "pending", available_at: new Date(Date.now() + delaySeconds * 1000).toISOString(), last_error: e.message || "Baileys send failed" }).eq("id", row.id);
    }
  }
}
async function processWorkerCommands() {
  const { data: commands, error } = await db.from("whatsapp_worker_commands").select("id,command").eq("state", "pending").order("created_at", { ascending: true }).limit(5);
  if (error) throw error;
  for (const command of commands || []) {
    const { data: claimed, error: claimError } = await db.from("whatsapp_worker_commands").update({ state: "processing", last_error: null }).eq("id", command.id).eq("state", "pending").select("id").maybeSingle();
    if (claimError) throw claimError;
    if (!claimed) continue;
    try {
      if (command.command === "start") await startSocket();
      await db.from("whatsapp_worker_commands").update({ state: "done", completed_at: new Date().toISOString() }).eq("id", command.id);
    } catch (e) {
      await db.from("whatsapp_worker_commands").update({ state: "failed", last_error: e.message || "Worker command failed", completed_at: new Date().toISOString() }).eq("id", command.id);
    }
  }
}
let queueRunning = false;
const timer = setInterval(async () => {
  if (queueRunning) return;
  queueRunning = true;
  try {
    await processWorkerCommands();
    await processTable(
      "public",
      "whatsapp_notification_outbox",
      "status",
      "pending",
      "sending",
      "sent",
      "failed",
      "attempt_count",
    );
    await processMessageOutbox();
    await processTable(
      "rss",
      "whatsapp_event_outbox",
      "state",
      "PENDING",
      "SENDING",
      "SENT",
      "FAILED",
      "attempts",
    );
    await processBotNotifications();
  } catch (e) {
    console.error("[QUEUE_ERROR]", e.message);
  } finally {
    queueRunning = false;
  }
}, pollMs);
async function shutdown() {
  stopping = true;
  clearInterval(timer);
  try {
    sock?.end(undefined);
  } catch {}
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
