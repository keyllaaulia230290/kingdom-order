"use client";
import { ChangeEvent, FormEvent, useEffect, useState } from "react";

type Ticket = { id: string; ticket_number: string; participant_name: string; whatsapp: string };
export default function GiveawayAdmin() {
  const [rows, setRows] = useState<Ticket[]>([]);
  const [images, setImages] = useState<(string | null)[]>(Array(5).fill(null));
  const [ticket, setTicket] = useState(""); const [name, setName] = useState(""); const [wa, setWa] = useState("");
  const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [busy, setBusy] = useState(false); const [uploading, setUploading] = useState<number | null>(null);
  async function load() {
    const [r, p] = await Promise.all([fetch("/api/giveaway?limit=100", { cache: "no-store" }), fetch("/api/giveaway/prizes", { cache: "no-store" })]);
    const j = await r.json(); const pj = await p.json();
    if (r.ok) setRows(j.tickets || []); else setError(j.error || "Gagal memuat data");
    if (p.ok) setImages(pj.images || Array(5).fill(null));
  }
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, []);
  async function upload(slot: number, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return;
    setUploading(slot); setError(""); setNotice("");
    try { const form = new FormData(); form.set("slot", String(slot)); form.set("file", file); const r = await fetch("/api/giveaway/prizes", { method: "POST", body: form }); const j = await r.json(); if (!r.ok) throw new Error(j.error || "Upload gagal"); setImages((old) => old.map((v, i) => i === slot - 1 ? j.url : v)); setNotice(`Foto hadiah ${slot} berhasil diperbarui.`); }
    catch (err) { setError(err instanceof Error ? err.message : "Upload gagal"); }
    finally { setUploading(null); e.target.value = ""; }
  }
  async function removeImage(slot: number) {
    if (!confirm(`Hapus foto hadiah ${slot}?`)) return;
    const r = await fetch("/api/giveaway/prizes", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slot }) }); const j = await r.json();
    if (!r.ok) setError(j.error || "Gagal menghapus foto"); else { setImages((old) => old.map((v, i) => i === slot - 1 ? null : v)); setNotice(`Foto hadiah ${slot} dihapus.`); }
  }
  async function add(e: FormEvent) { e.preventDefault(); setBusy(true); setError(""); try { const r = await fetch("/api/giveaway", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket_number: ticket, participant_name: name, whatsapp: wa }) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); setTicket(""); setName(""); setWa(""); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Gagal menambah tiket"); } finally { setBusy(false); } }
  async function edit(row: Ticket) { const n = prompt("Nama peserta", row.participant_name); if (n === null) return; const w = prompt("Nomor WhatsApp", row.whatsapp); if (w === null) return; const t = prompt("Nomor tiket", row.ticket_number); if (t === null) return; const res = await fetch("/api/giveaway", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id, participant_name: n, whatsapp: w, ticket_number: t }) }); const j = await res.json(); if (!res.ok) setError(j.error || "Gagal mengubah tiket"); else await load(); }
  async function remove(id: string) { if (!confirm("Hapus tiket ini?")) return; const r = await fetch("/api/giveaway", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) }); const j = await r.json(); if (!r.ok) setError(j.error || "Gagal menghapus"); else await load(); }
  const field: React.CSSProperties = { display: "block", width: "100%", padding: 10, marginTop: 6, border: "1px solid #cbd5e1", borderRadius: 8 };
  return <main className="giveaway-admin-page" style={{ padding: 24, maxWidth: 1100, margin: "0 auto", color: "#e2e8f0" }}>
    <h1 style={{ fontSize: 30, fontWeight: 800 }}>Giveaway Tahun Baru</h1><p style={{ color: "#94a3b8", marginTop: 6 }}>Kelola foto hadiah dan tiket giveaway AJRAGAMING.</p>
    <section style={{ marginTop: 28, padding: 20, background: "#0f172a", border: "1px solid #334155", borderRadius: 16 }}>
      <h2 style={{ fontSize: 20, fontWeight: 750 }}>Foto Hadiah Giveaway</h2><p style={{ color: "#94a3b8", fontSize: 13, margin: "6px 0 18px" }}>Atur maksimal 5 foto akun game. Format JPG, PNG, WEBP; maksimal 8 MB per foto. Foto langsung tampil di halaman Giveaway.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 18 }}>
        {images.map((url, i) => <div key={i} style={{ minWidth: 0 }}><div style={{ aspectRatio: "1.55 / 1", transform: "rotate(-3deg)", overflow: "hidden", borderRadius: 12, border: "1px solid #475569", background: "linear-gradient(135deg,#172554,#0f172a)", boxShadow: "0 12px 25px #0006" }}>{url ? <img src={url} alt={`Hadiah giveaway ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <div style={{ height: "100%", display: "grid", placeItems: "center", color: "#94a3b8", fontWeight: 700 }}>HADIAH {i + 1}</div>}</div><div style={{ display: "flex", gap: 7, marginTop: 15, flexWrap: "wrap" }}><label style={{ cursor: "pointer", background: "#0e7490", color: "white", borderRadius: 8, padding: "8px 10px", fontSize: 12 }}>{uploading === i + 1 ? "Mengunggah..." : url ? "Ganti Foto" : "Upload Foto"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading !== null} onChange={(e) => upload(i + 1, e)} style={{ display: "none" }} /></label>{url && <button onClick={() => removeImage(i + 1)} style={{ background: "#7f1d1d", color: "white", borderRadius: 8, padding: "8px 10px", fontSize: 12 }}>Hapus</button>}</div><small style={{ color: "#64748b" }}>Slot {i + 1} dari 5</small></div>)}
      </div>
    </section>
    <form className="giveaway-admin-form" onSubmit={add} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12, background: "#f4f7fb", color: "#0f172a", padding: 18, borderRadius: 12, margin: "24px 0" }}><label>Nomor Tiket<input required value={ticket} onChange={e => setTicket(e.target.value)} style={field} /></label><label>Nama Peserta<input required value={name} onChange={e => setName(e.target.value)} style={field} /></label><label>Nomor WhatsApp<input required value={wa} onChange={e => setWa(e.target.value)} style={field} /></label><button disabled={busy} style={{ alignSelf: "end", padding: 12, borderRadius: 8, background: "#0e7490", color: "white" }}>{busy ? "Menyimpan..." : "Tambah Tiket"}</button></form>
    {error && <p role="alert" style={{ color: "#fca5a5", margin: "10px 0" }}>{error}</p>}{notice && <p role="status" style={{ color: "#86efac", margin: "10px 0" }}>{notice}</p>}
    <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}><thead><tr>{["Tiket", "Nama", "WhatsApp", "Aksi"].map(x => <th key={x} style={{ textAlign: "left", padding: 10 }}>{x}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.id}><td style={{ padding: 10, borderTop: "1px solid #334155" }}>{row.ticket_number}</td><td style={{ padding: 10, borderTop: "1px solid #334155" }}>{row.participant_name}</td><td style={{ padding: 10, borderTop: "1px solid #334155" }}>{row.whatsapp}</td><td style={{ padding: 10, borderTop: "1px solid #334155" }}><button onClick={() => edit(row)}>Edit</button> <button onClick={() => remove(row.id)}>Hapus</button></td></tr>)}</tbody></table></div>
  </main>;
}
