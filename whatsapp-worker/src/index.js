import "dotenv/config";
import { createClient } from "@supabase/supabase-js";
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState as loadMultiFileAuthState,
  fetchLatestBaileysVersion,
} from "@whiskeysockets/baileys";
import P from "pino";
import QRCode from "qrcode";
import { createServer } from "node:http";
import { mkdir } from "node:fs/promises";

const {
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  BAILEYS_API_KEY,
  BAILEYS_WEBHOOK_URL,
  BAILEYS_WEBHOOK_SECRET,
} = process.env;
const authDir = process.env.BAILEYS_AUTH_DIR || "./auth_info";
const port = Number(process.env.PORT || 3030);
const pollMs = Math.max(1500, Number(process.env.POLL_INTERVAL_MS || 4000));
const batchSize = Math.min(
  30,
  Math.max(1, Number(process.env.BATCH_SIZE || 10)),
);
if (
  !SUPABASE_URL ||
  !SUPABASE_SERVICE_ROLE_KEY ||
  !BAILEYS_API_KEY ||
  !BAILEYS_WEBHOOK_URL ||
  !BAILEYS_WEBHOOK_SECRET
) {
  console.error(
    "Required ENV: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BAILEYS_API_KEY, BAILEYS_WEBHOOK_URL, BAILEYS_WEBHOOK_SECRET",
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
function auth(req, res) {
  if (req.headers["x-api-key"] !== BAILEYS_API_KEY) {
    res.writeHead(401, { "content-type": "application/json" });
    res.end('{"error":"Unauthorized"}');
    return false;
  }
  return true;
}
const server = createServer(async (req, res) => {
  if (!auth(req, res)) return;
  const url = new URL(req.url || "/", `http://127.0.0.1:${port}`);
  const json = (code, obj) => {
    res.writeHead(code, {
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    res.end(JSON.stringify(obj));
  };
  if (req.method === "GET" && url.pathname === "/status")
    return json(200, {
      status,
      me: connectedPhone ? { id: connectedPhone } : null,
    });
  if (req.method === "GET" && url.pathname === "/qr")
    return json(200, { status, qr: qrDataUrl });
  if (req.method === "POST" && url.pathname === "/start") {
    void startSocket();
    return json(202, { success: true, status });
  }
  if (req.method === "POST" && url.pathname === "/send") {
    let raw = "";
    for await (const c of req) {
      raw += c;
      if (raw.length > 64 * 1024) return json(413, { error: "Request body too large" });
    }
    try {
      const b = JSON.parse(raw);
      const result = await sendText(b.to, b.text);
      return json(200, { success: true, id: result.key?.id });
    } catch (e) {
      return json(502, { error: e.message || "Send failed" });
    }
  }
  return json(404, { error: "Not found" });
});
server.listen(port, "127.0.0.1", () =>
  console.log(`[WORKER] AJRAGAMING Baileys API listening on 127.0.0.1:${port}`),
);
void startSocket();
let queueRunning = false;
const timer = setInterval(async () => {
  if (queueRunning) return;
  queueRunning = true;
  try {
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
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
