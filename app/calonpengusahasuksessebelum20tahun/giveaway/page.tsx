"use client";
import {
  ChangeEvent,
  FormEvent,
  useCallback,
  useEffect,
  useState,
} from "react";

type Ticket = {
  id: string;
  ticket_number: string;
  participant_name: string;
  whatsapp: string;
};
export default function GiveawayAdmin() {
  const [rows, setRows] = useState<Ticket[]>([]);
  const [images, setImages] = useState<(string | null)[]>(Array(5).fill(null));
  const [ticket, setTicket] = useState("");
  const [name, setName] = useState("");
  const [wa, setWa] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<number | null>(null);
  const [page, setPage] = useState(1),
    [total, setTotal] = useState(0);
  const [bulk, setBulk] = useState(""),
    [open, setOpen] = useState(false);
  const [report, setReport] = useState<{
    added: number;
    failed: number;
    failures: { line: number; ticket: string; reason: string }[];
  } | null>(null);
  const pages = Math.max(1, Math.ceil(total / 10));
  const start = Math.max(2, Math.min(page - 1, pages - 3));
  const numbers = Array.from(
    new Set([1, start, start + 1, start + 2, pages]),
  ).filter((n) => n <= pages);
  const button = {
    padding: "10px 12px",
    background: "#0e7490",
    borderRadius: 8,
    color: "white",
  };
  const load = useCallback(async function loadPage(
    target: number,
  ): Promise<void> {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/giveaway?admin=1&page=" + target, {
        cache: "no-store",
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      if (!data.tickets.length && target > 1)
        return await loadPage(
          Math.max(1, Math.min(target - 1, data.totalPages)),
        );
      setPage(target);
      setRows(data.tickets);
      setTotal(data.totalTickets);
    } catch (e) {
      setRows([]);
      setTotal(0);
      setPage(1);
      setError(e instanceof Error ? e.message : "Gagal memuat tiket");
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      void load(1);
      fetch("/api/giveaway/prizes", { cache: "no-store" })
        .then((r) => r.json())
        .then((j) => {
          if (j.images) setImages(j.images);
        })
        .catch(() => setError("Gagal memuat hadiah"));
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);
  async function upload(slot: number, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(slot);
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.set("slot", String(slot));
      form.set("file", file);
      const r = await fetch("/api/giveaway/prizes", {
        method: "POST",
        body: form,
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Upload gagal");
      setImages((old) => old.map((v, i) => (i === slot - 1 ? j.url : v)));
      setNotice(`Foto hadiah ${slot} berhasil diperbarui.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload gagal");
    } finally {
      setUploading(null);
      e.target.value = "";
    }
  }
  async function removeImage(slot: number) {
    if (!confirm(`Hapus foto hadiah ${slot}?`)) return;
    const r = await fetch("/api/giveaway/prizes", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slot }),
    });
    const j = await r.json();
    if (!r.ok) setError(j.error || "Gagal menghapus foto");
    else {
      setImages((old) => old.map((v, i) => (i === slot - 1 ? null : v)));
      setNotice(`Foto hadiah ${slot} dihapus.`);
    }
  }

  async function save(method: string, body: object) {
    setBusy(true);
    setError("");
    setNotice("");
    setReport(null);
    try {
      const res = await fetch("/api/giveaway", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan tiket");
      if ("bulk" in body) {
        setReport(data);
        const lines = bulk.split(/\r?\n/);
        setBulk(
          data.failures
            .map(({ line }: { line: number }) => lines[line - 1])
            .join("\n"),
        );
      } else if (method === "POST") {
        setTicket("");
        setName("");
        setWa("");
        setNotice("Tiket berhasil ditambahkan.");
      }
      await load(method === "POST" ? 1 : page);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan tiket");
    } finally {
      setBusy(false);
    }
  }
  function add(e: FormEvent) {
    e.preventDefault();
    void save("POST", {
      ticket_number: ticket,
      participant_name: name,
      whatsapp: wa,
    });
  }
  async function edit(row: Ticket) {
    const n = prompt("Nama peserta", row.participant_name);
    if (n === null) return;
    const w = prompt("Nomor WhatsApp", row.whatsapp);
    if (w === null) return;
    const t = prompt("Nomor tiket", row.ticket_number);
    if (t === null) return;
    await save("PATCH", {
      id: row.id,
      participant_name: n,
      whatsapp: w,
      ticket_number: t,
    });
  }
  function remove(id: string) {
    if (confirm("Hapus tiket ini?")) void save("DELETE", { id });
  }
  const field: React.CSSProperties = {
    display: "block",
    width: "100%",
    padding: 10,
    marginTop: 6,
    border: "1px solid #cbd5e1",
    borderRadius: 8,
  };
  return (
    <main
      className="giveaway-admin-page"
      style={{
        padding: 24,
        maxWidth: 1100,
        margin: "0 auto",
        color: "#e2e8f0",
      }}
    >
      <h1 style={{ fontSize: 30, fontWeight: 800 }}>Giveaway Tahun Baru</h1>
      <p style={{ color: "#94a3b8", marginTop: 6 }}>
        Kelola foto hadiah dan tiket giveaway AJRAGAMING.
      </p>
      <section
        style={{
          marginTop: 28,
          padding: 20,
          background: "#0f172a",
          border: "1px solid #334155",
          borderRadius: 16,
        }}
      >
        <h2 style={{ fontSize: 20, fontWeight: 750 }}>Foto Hadiah Giveaway</h2>
        <p style={{ color: "#94a3b8", fontSize: 13, margin: "6px 0 18px" }}>
          Atur maksimal 5 foto akun game. Format JPG, PNG, WEBP; maksimal 8 MB
          per foto. Foto langsung tampil di halaman Giveaway.
        </p>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))",
            gap: 18,
          }}
        >
          {images.map((url, i) => (
            <div key={i} style={{ minWidth: 0 }}>
              <div
                style={{
                  aspectRatio: "1.55 / 1",
                  transform: "rotate(-3deg)",
                  overflow: "hidden",
                  borderRadius: 12,
                  border: "1px solid #475569",
                  background: "linear-gradient(135deg,#172554,#0f172a)",
                  boxShadow: "0 12px 25px #0006",
                }}
              >
                {url ? (
                  <img
                    src={url}
                    alt={`Hadiah giveaway ${i + 1}`}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                    }}
                  />
                ) : (
                  <div
                    style={{
                      height: "100%",
                      display: "grid",
                      placeItems: "center",
                      color: "#94a3b8",
                      fontWeight: 700,
                    }}
                  >
                    HADIAH {i + 1}
                  </div>
                )}
              </div>
              <div
                style={{
                  display: "flex",
                  gap: 7,
                  marginTop: 15,
                  flexWrap: "wrap",
                }}
              >
                <label
                  style={{
                    cursor: "pointer",
                    background: "#0e7490",
                    color: "white",
                    borderRadius: 8,
                    padding: "8px 10px",
                    fontSize: 12,
                  }}
                >
                  {uploading === i + 1
                    ? "Mengunggah..."
                    : url
                      ? "Ganti Foto"
                      : "Upload Foto"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploading !== null}
                    onChange={(e) => upload(i + 1, e)}
                    style={{ display: "none" }}
                  />
                </label>
                {url && (
                  <button
                    onClick={() => removeImage(i + 1)}
                    style={{
                      background: "#7f1d1d",
                      color: "white",
                      borderRadius: 8,
                      padding: "8px 10px",
                      fontSize: 12,
                    }}
                  >
                    Hapus
                  </button>
                )}
              </div>
              <small style={{ color: "#64748b" }}>Slot {i + 1} dari 5</small>
            </div>
          ))}
        </div>
      </section>
      <form
        className="giveaway-admin-form"
        onSubmit={add}
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,180px),1fr))",
          gap: 12,
          background: "#f4f7fb",
          color: "#0f172a",
          padding: 18,
          borderRadius: 12,
          margin: "24px 0",
        }}
      >
        <label>
          Nomor Tiket
          <input
            required
            value={ticket}
            onChange={(e) => setTicket(e.target.value)}
            style={field}
          />
        </label>
        <label>
          Nama Peserta
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={field}
          />
        </label>
        <label>
          Nomor WhatsApp
          <input
            required
            value={wa}
            onChange={(e) => setWa(e.target.value)}
            style={field}
          />
        </label>
        <button
          disabled={busy}
          style={{
            alignSelf: "end",
            padding: 12,
            borderRadius: 8,
            background: "#0e7490",
            color: "white",
          }}
        >
          {busy ? "Menyimpan..." : "Tambah Tiket"}
        </button>
        <button
          type="button"
          disabled={busy}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          style={{
            ...button,
            alignSelf: "end",
            padding: 12,
            background: "#334155",
          }}
        >
          Tambah Bulk
        </button>
      </form>
      {open && (
        <form
          className="giveaway-admin-form"
          style={{ padding: 18, borderRadius: 12, marginBottom: 20 }}
          onSubmit={(e) => {
            e.preventDefault();
            void save("POST", { bulk });
          }}
        >
          <label>
            Satu tiket per baris · NomorTiket:NamaPeserta:NomorWhatsApp
            <textarea
              required
              rows={6}
              disabled={busy}
              style={{
                ...field,
                background: "#081625",
                color: "white",
                fontSize: 16,
                marginBottom: 12,
              }}
              placeholder="AJR-12345:Budi:081234567890"
              value={bulk}
              onChange={(e) => setBulk(e.target.value)}
            />
          </label>
          <button style={button} disabled={busy || !bulk.trim()}>
            Simpan Semua Tiket
          </button>
          {report && (
            <div
              role="status"
              style={{ marginTop: 12, overflowWrap: "anywhere" }}
            >
              {report.added} tiket berhasil ditambahkan · {report.failed} gagal
              {report.failed > 0 && (
                <>
                  <p>Hanya baris gagal yang tersisa di kolom input.</p>
                  <ul style={{ maxHeight: 220, overflowY: "auto" }}>
                    {report.failures.map((f) => (
                      <li key={f.line}>
                        Baris {f.line} {f.ticket} — {f.reason}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </form>
      )}
      {error && (
        <p role="alert" style={{ color: "#fca5a5", margin: "10px 0" }}>
          {error}
        </p>
      )}
      {notice && (
        <p role="status" style={{ color: "#86efac", margin: "10px 0" }}>
          {notice}
        </p>
      )}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {["Tiket", "Nama", "WhatsApp", "Aksi"].map((x) => (
                <th key={x} style={{ textAlign: "left", padding: 10 }}>
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td style={{ padding: 10, borderTop: "1px solid #334155" }}>
                  {row.ticket_number}
                </td>
                <td style={{ padding: 10, borderTop: "1px solid #334155" }}>
                  {row.participant_name}
                </td>
                <td style={{ padding: 10, borderTop: "1px solid #334155" }}>
                  {row.whatsapp}
                </td>
                <td style={{ padding: 10, borderTop: "1px solid #334155" }}>
                  <button disabled={busy} onClick={() => edit(row)}>
                    Edit
                  </button>{" "}
                  <button disabled={busy} onClick={() => remove(row.id)}>
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p aria-live="polite" style={{ marginBlock: 16 }}>
        Menampilkan {total ? (page - 1) * 10 + 1 : 0}–
        {(page - 1) * 10 + rows.length} dari {total} tiket
      </p>
      <nav
        aria-label="Halaman tiket"
        style={{
          display: "flex",
          gap: 6,
          alignItems: "center",
          flexWrap: "wrap",
        }}
      >
        <button
          style={{ ...button, opacity: page === 1 ? 0.5 : 1 }}
          disabled={busy || page === 1}
          onClick={() => load(page - 1)}
        >
          ‹ Previous
        </button>
        {numbers.map((n, i) => (
          <span key={n}>
            {i > 0 && n > numbers[i - 1] + 1 && " … "}
            <button
              style={{
                ...button,
                background: n === page ? "#0e7490" : "#1e293b",
              }}
              aria-current={n === page ? "page" : undefined}
              disabled={busy || n === page}
              onClick={() => load(n)}
            >
              {n}
            </button>
          </span>
        ))}
        <button
          style={{ ...button, opacity: page === pages ? 0.5 : 1 }}
          disabled={busy || page === pages}
          onClick={() => load(page + 1)}
        >
          Next ›
        </button>
      </nav>
    </main>
  );
}
