"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  CircleAlert,
  Clock3,
  RefreshCw,
  ShieldCheck,
  Wifi,
  WifiOff,
} from "lucide-react";

type Conversation = {
  wa_id: string;
  state: string;
  context: Record<string, unknown>;
  is_human_handoff: boolean;
  last_message_at: string | null;
};
type Outbox = { id: string; recipient: string; message: string; status: string; attempt_count: number; last_error: string | null; created_at: string };
type Session = {
  status: string;
  session?: { me?: { id?: string } | null };
  qr?: string | null;
};

const statusLabel: Record<string, string> = {
  WORKING: "Terhubung",
  SCAN_QR_CODE: "Menunggu pemindaian QR",
  CONNECTING: "Menghubungkan",
  CLOSED: "Terputus",
  FAILED: "Gagal",
  UNKNOWN: "Tidak diketahui",
};

export default function WhatsAppAdminPage() {
  const [rows, setRows] = useState<Conversation[]>([]);
  const [outbox, setOutbox] = useState<Outbox[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [waStatus, setWaStatus] = useState("UNKNOWN");
  const [phone, setPhone] = useState("");
  const [qr, setQr] = useState("");
  const [starting, setStarting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sendTo, setSendTo] = useState("");
  const [sendMessage, setSendMessage] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/whatsapp/conversations", {
      cache: "no-store",
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || "Gagal memuat percakapan.");
    setRows(Array.isArray(j.data) ? j.data : []);
  }, []);

  const loadOutbox = useCallback(async () => {
    const r = await fetch("/api/admin/whatsapp/outbox", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || "Gagal memuat antrean pesan.");
    setOutbox(Array.isArray(j.data) ? j.data : []);
  }, []);

  const loadSession = useCallback(async () => {
    const r = await fetch("/api/admin/whatsapp/session", { cache: "no-store" });
    const j = (await r.json()) as Session & { error?: string };
    if (!r.ok) throw new Error(j.error || "Gagal membaca status Baileys.");
    setWaStatus(j.status || "UNKNOWN");
    setPhone(j.session?.me?.id || "");
    setQr(typeof j.qr === "string" ? j.qr : "");
  }, []);

  const refresh = useCallback(async () => {
    setError("");
    try {
      await Promise.all([load(), loadSession(), loadOutbox()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memperbarui data.");
    } finally {
      setLoading(false);
    }
  }, [load, loadSession, loadOutbox]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => {
      void refresh();
    }, 0);
    const timer = window.setInterval(() => {
      void loadSession().catch(() => undefined);
    }, 5000);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(timer);
    };
  }, [refresh, loadSession]);

  async function startSession() {
    if (starting) return;
    setStarting(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch("/api/admin/whatsapp/session", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Gagal memulai koneksi WhatsApp.");
      await loadSession();
      setNotice(
        "Permintaan koneksi diterima. Status akan diperbarui otomatis.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memulai koneksi.");
    } finally {
      setStarting(false);
    }
  }

  async function action(wa_id: string, actionName: string) {
    setBusy(wa_id);
    setError("");
    setNotice("");
    try {
      const r = await fetch("/api/admin/whatsapp/conversations", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wa_id, action: actionName }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Gagal memperbarui percakapan.");
      await load();
      setNotice("Status percakapan berhasil diperbarui.");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Gagal memperbarui percakapan.",
      );
    } finally {
      setBusy("");
    }
  }

  async function sendManualMessage(event: React.FormEvent) {
    event.preventDefault(); setSending(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/whatsapp/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: sendTo, message: sendMessage }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "Gagal mengantrekan pesan.");
      setSendMessage(""); setNotice(result.message || "Pesan masuk antrean WhatsApp.");
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal mengirim pesan."); }
    finally { setSending(false); }
  }

  async function retryMessage(id: string) {
    setBusy(id); setError(""); setNotice("");
    try {
      const r = await fetch("/api/admin/whatsapp/outbox", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || "Gagal mengulang pesan.");
      await loadOutbox(); setNotice("Pesan dimasukkan kembali ke antrean.");
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal mengulang pesan."); }
    finally { setBusy(""); }
  }

  const connected = waStatus === "WORKING";
  return (
    <main className="admin-page wa-admin">
      <div className="admin-container">
        <header className="admin-header">
          <div>
            <span className="admin-brand">AJRAGAMING / OPERASIONAL</span>
            <h1>WhatsApp Auto Order</h1>
            <p>
              Pantau koneksi Baileys, percakapan pelanggan, dan pengalihan ke
              admin.
            </p>
          </div>
          <a className="admin-back" href="/calonpengusahasuksessebelum20tahun">
            Kembali
          </a>
        </header>

        {error && (
          <div className="wa-alert wa-alert-error" role="alert">
            <CircleAlert size={18} />
            {error}
          </div>
        )}
        {notice && (
          <div className="wa-alert wa-alert-success" role="status">
            <CheckCircle2 size={18} />
            {notice}
          </div>
        )}

        <section
          className="wa-connection"
          aria-labelledby="wa-connection-title"
        >
          <div className="wa-connection-main">
            <div className="wa-section-kicker">
              <Activity size={15} /> STATUS LAYANAN
            </div>
            <h2 id="wa-connection-title">
              Koneksi WhatsApp <span>Baileys</span>
            </h2>
            <div className="wa-status-line">
              <span
                className={`wa-status-dot ${connected ? "is-online" : ""}`}
              />
              <strong>{statusLabel[waStatus] || waStatus}</strong>
              <span className="wa-status-code">{waStatus}</span>
            </div>
            <p className="wa-connection-copy">
              Status dibaca langsung dari worker. Panel memperbarui informasi
              koneksi secara otomatis setiap 5 detik.
            </p>
            {phone && (
              <p className="wa-phone">
                <ShieldCheck size={15} /> Perangkat: {phone.split(":")[0]}
              </p>
            )}
            <div className="wa-actions">
              <button
                className="wa-button wa-button-primary"
                onClick={startSession}
                disabled={starting || connected}
              >
                <RefreshCw size={16} className={starting ? "wa-spin" : ""} />
                {starting
                  ? "Memproses..."
                  : connected
                    ? "WhatsApp Terhubung"
                    : "Mulai / Sambungkan"}
              </button>
              <button
                className="wa-button wa-button-secondary"
                onClick={() => void refresh()}
                disabled={loading}
              >
                <RefreshCw size={16} /> Perbarui Status
              </button>
            </div>
          </div>
          <div className="wa-connection-side">
            {qr ? (
              <>
                <img src={qr} alt="QR Code untuk menautkan WhatsApp" />
                <p>Buka WhatsApp, pilih Perangkat tertaut, lalu Tautkan perangkat.</p>
              </>
            ) : (
              <div
                className={`wa-connection-placeholder ${connected ? "connected" : ""}`}
              >
                {connected ? <Wifi size={34} /> : <WifiOff size={34} />}
                <strong>
                  {connected ? "Sesi aktif" : "QR belum tersedia"}
                </strong>
                <span>
                  {connected
                    ? "Tidak perlu memindai ulang."
                    : "QR akan tampil ketika worker meminta pemindaian."}
                </span>
              </div>
            )}
          </div>
        </section>

        <section className="wa-conversations wa-manual-send">
          <div className="wa-table-heading"><div><h2>Kirim pesan dari admin</h2><p>Pesan masuk antrean Supabase dan dikirim otomatis oleh worker. Tidak memanggil endpoint kirim publik.</p></div></div>
          <form onSubmit={sendManualMessage} className="wa-manual-form">
            <label>Nomor WhatsApp<input required value={sendTo} onChange={e=>setSendTo(e.target.value)} placeholder="08xxxxxxxxxx" /></label>
            <label>Isi pesan<textarea required maxLength={4000} rows={4} value={sendMessage} onChange={e=>setSendMessage(e.target.value)} placeholder="Tulis pesan untuk pelanggan..." /></label>
            <button className="wa-button wa-button-primary" disabled={sending || !sendTo.trim() || !sendMessage.trim()}>{sending ? "Memasukkan antrean..." : "Masukkan ke antrean pengiriman"}</button>
          </form>
        </section>

        <section className="wa-conversations">
          <div className="wa-table-heading"><div><h2>Antrean pengiriman pesan</h2><p>Pesan otomatis dan manual, termasuk riwayat status dan percobaan ulang.</p></div><span className="wa-count">{outbox.length} pesan terbaru</span></div>
          <div className="wa-table-wrap"><table className="customer-table"><thead><tr><th>PENERIMA</th><th>PESAN</th><th>STATUS</th><th>PERCOBAAN</th><th>AKSI</th></tr></thead><tbody>{outbox.map(row=><tr key={row.id}><td>{row.recipient}</td><td>{row.message.slice(0,100)}{row.message.length>100?'…':''}{row.last_error&&<small className="wa-date">{row.last_error}</small>}</td><td>{row.status.toUpperCase()}</td><td>{row.attempt_count}</td><td>{row.status==='failed'?<button className="wa-button wa-button-small" disabled={busy===row.id} onClick={()=>void retryMessage(row.id)}>Coba lagi</button>:'—'}</td></tr>)}</tbody></table>{!outbox.length&&<div className="wa-empty">Belum ada pesan di antrean.</div>}</div>
        </section>

        <section className="wa-conversations">
          <div className="wa-table-heading">
            <div>
              <h2>Percakapan pelanggan</h2>
              <p>Daftar sesi percakapan dan status penanganannya.</p>
            </div>
            <span className="wa-count">{rows.length} percakapan</span>
          </div>
          <div className="wa-table-wrap">
            <table className="customer-table">
              <thead>
                <tr>
                  <th>WHATSAPP</th>
                  <th>ALUR</th>
                  <th>PENANGANAN</th>
                  <th>TERAKHIR AKTIF</th>
                  <th>AKSI</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.wa_id}>
                    <td className="wa-id">{row.wa_id}</td>
                    <td>{row.state.replaceAll("_", " ")}</td>
                    <td>
                      <span
                        className={`wa-handoff ${row.is_human_handoff ? "admin" : "bot"}`}
                      >
                        {row.is_human_handoff ? "Admin" : "Bot"}
                      </span>
                    </td>
                    <td>
                      {row.last_message_at ? (
                        <span className="wa-date">
                          <Clock3 size={14} />
                          {new Date(row.last_message_at).toLocaleString(
                            "id-ID",
                          )}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <button
                        className="wa-button wa-button-small"
                        disabled={busy === row.wa_id || !row.is_human_handoff}
                        onClick={() =>
                          void action(row.wa_id, "release_handoff")
                        }
                      >
                        {busy === row.wa_id ? "Memproses..." : "Lepas handoff"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <div className="wa-empty">
                {loading
                  ? "Memuat percakapan..."
                  : "Belum ada percakapan yang tercatat."}
              </div>
            )}
          </div>
        </section>
      </div>
      <style jsx>{`
        .wa-admin {
          color: #e8eef8;
        }
        .wa-manual-form { display:grid; gap:12px; max-width:720px; }
        .wa-manual-form label { display:grid; gap:6px; color:#aebed3; font-size:13px; }
        .wa-manual-form input,.wa-manual-form textarea { width:100%; padding:11px 12px; border:1px solid #33445c; border-radius:8px; background:#0b1422; color:#f3f6fb; }
        .wa-alert {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 15px;
          margin: 0 0 14px;
          border: 1px solid;
          border-radius: 8px;
          font-size: 14px;
        }
        .wa-alert-error {
          color: #fecaca;
          background: #451a1a;
          border-color: #7f1d1d;
        }
        .wa-alert-success {
          color: #bbf7d0;
          background: #102b20;
          border-color: #166534;
        }
        .wa-connection {
          display: grid;
          grid-template-columns: minmax(0, 1.35fr) minmax(240px, 0.65fr);
          gap: 26px;
          padding: 26px;
          margin: 22px 0;
          background: #101a2a;
          border: 1px solid #26364d;
          border-radius: 12px;
        }
        .wa-section-kicker {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #8ea4c2;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 1.4px;
        }
        .wa-connection h2 {
          margin: 13px 0 15px;
          font-size: 24px;
          letter-spacing: -0.5px;
        }
        .wa-connection h2 span {
          color: #60a5fa;
        }
        .wa-status-line {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .wa-status-dot {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: #f59e0b;
        }
        .wa-status-dot.is-online {
          background: #22c55e;
          box-shadow: 0 0 0 4px #22c55e20;
        }
        .wa-status-code {
          padding: 3px 7px;
          border-radius: 4px;
          background: #1e293b;
          color: #9fb1c9;
          font:
            11px ui-monospace,
            monospace;
        }
        .wa-connection-copy {
          max-width: 540px;
          margin: 12px 0;
          color: #9aabc2;
          font-size: 13px;
          line-height: 1.65;
        }
        .wa-phone {
          display: flex;
          align-items: center;
          gap: 7px;
          color: #a7f3d0;
          font-size: 13px;
        }
        .wa-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 9px;
          margin-top: 20px;
        }
        .wa-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 38px;
          padding: 0 13px;
          border: 1px solid transparent;
          border-radius: 7px;
          font-size: 13px;
          font-weight: 650;
          transition:
            background 0.15s,
            border-color 0.15s,
            transform 0.15s;
        }
        .wa-button:focus-visible {
          outline: 2px solid #93c5fd;
          outline-offset: 2px;
        }
        .wa-button:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .wa-button-primary {
          background: #2563eb;
          color: white;
        }
        .wa-button-primary:hover:not(:disabled) {
          background: #1d4ed8;
        }
        .wa-button-secondary,
        .wa-button-small {
          background: #172438;
          color: #d6e2f2;
          border-color: #34465f;
        }
        .wa-button-secondary:hover:not(:disabled),
        .wa-button-small:hover:not(:disabled) {
          background: #22334c;
        }
        .wa-connection-side {
          display: grid;
          place-items: center;
          min-height: 190px;
          border-left: 1px solid #29394e;
          padding-left: 24px;
          text-align: center;
        }
        .wa-connection-side img {
          width: 190px;
          max-width: 100%;
          padding: 9px;
          background: #fff;
          border-radius: 6px;
        }
        .wa-connection-side p {
          max-width: 220px;
          color: #9aabc2;
          font-size: 12px;
          line-height: 1.5;
        }
        .wa-connection-placeholder {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 9px;
          color: #8295af;
        }
        .wa-connection-placeholder.connected {
          color: #86efac;
        }
        .wa-connection-placeholder strong {
          color: #e2e8f0;
          font-size: 14px;
        }
        .wa-connection-placeholder span {
          max-width: 210px;
          color: #91a2b8;
          font-size: 12px;
          line-height: 1.5;
        }
        .wa-conversations {
          margin-top: 28px;
        }
        .wa-table-heading {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 13px;
        }
        .wa-table-heading h2 {
          margin: 0;
          font-size: 19px;
        }
        .wa-table-heading p {
          margin: 5px 0 0;
          color: #91a2b8;
          font-size: 13px;
        }
        .wa-count {
          color: #9fb1c9;
          font-size: 12px;
        }
        .wa-table-wrap {
          overflow-x: auto;
          border: 1px solid #26364d;
          border-radius: 9px;
        }
        .wa-table-wrap :global(table) {
          min-width: 720px;
          width: 100%;
        }
        .wa-id {
          font-family: ui-monospace, monospace;
          font-size: 12px;
        }
        .wa-handoff {
          display: inline-flex;
          padding: 4px 8px;
          border-radius: 4px;
          font-size: 11px;
          font-weight: 700;
        }
        .wa-handoff.admin {
          background: #422006;
          color: #fcd34d;
        }
        .wa-handoff.bot {
          background: #123323;
          color: #86efac;
        }
        .wa-date {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #aab9cc;
          font-size: 12px;
        }
        .wa-button-small {
          min-height: 31px;
          font-size: 12px;
        }
        .wa-empty {
          padding: 28px;
          text-align: center;
          color: #93a4ba;
          font-size: 13px;
        }
        .wa-spin {
          animation: spin 1s linear infinite;
        }
        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }
        @media (max-width: 700px) {
          .wa-connection {
            grid-template-columns: 1fr;
            padding: 18px;
            gap: 18px;
          }
          .wa-connection-side {
            border-left: 0;
            border-top: 1px solid #29394e;
            padding: 18px 0 0;
            min-height: 130px;
          }
          .wa-table-heading {
            align-items: flex-start;
          }
          .wa-connection h2 {
            font-size: 21px;
          }
        }
        @media (prefers-reduced-motion: reduce) {
          .wa-button {
            transition: none;
          }
          .wa-spin {
            animation: none;
          }
        }
      `}</style>
    </main>
  );
}
