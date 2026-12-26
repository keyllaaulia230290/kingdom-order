"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Save, RotateCw } from "lucide-react";

type RenewalPackage = { id: string; code: string; name: string; duration_days: number; price: number; is_active: boolean; sort_order: number };
type RenewalBot = { bot_name: string; igg_id: string; linked_phone: string | null; expiry_before: string | null; expiry_after: string | null; renewal_status: string; failure_message: string | null; extended_at: string | null };
type RenewalTransaction = { id: string; buyer_name: string; buyer_phone: string; package_name: string; duration_days: number; unit_price: number; bot_count: number; subtotal: number; discount: number; promo_code: string | null; total: number; payment_status: string; renewal_status: string; created_at: string; paid_at: string | null; bots: RenewalBot[] };
type PackageForm = { code: string; name: string; duration_days: number; price: number; is_active: boolean; sort_order: number };
const blank: PackageForm = { code: "", name: "", duration_days: 30, price: 0, is_active: false, sort_order: 7 };
const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value) || 0);
const date = (value: string | null) => value ? new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function BotRenewalsAdminPage() {
  const [packages, setPackages] = useState<RenewalPackage[]>([]);
  const [transactions, setTransactions] = useState<RenewalTransaction[]>([]);
  const [form, setForm] = useState<PackageForm>(blank);
  const [editing, setEditing] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/bot-renewals", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Gagal memuat data perpanjangan.");
      setPackages(result.packages || []);
      setTransactions(result.transactions || []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal memuat data perpanjangan.");
      setMessageError(true);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  function edit(item: RenewalPackage) {
    setEditing(item.id);
    setForm({ code: item.code, name: item.name, duration_days: item.duration_days, price: item.price, is_active: item.is_active, sort_order: item.sort_order });
    setMessage("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/bot-renewals", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { id: editing, ...form } : form),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Gagal menyimpan paket.");
      setForm(blank);
      setEditing(null);
      await load();
      setMessage("Paket berhasil disimpan.");
      setMessageError(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Gagal menyimpan paket.");
      setMessageError(true);
    } finally { setBusy(false); }
  }

  async function toggle(item: RenewalPackage) {
    const response = await fetch("/api/admin/bot-renewals", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id, is_active: !item.is_active }) });
    const result = await response.json();
    if (!response.ok) { setMessage(result.error || "Gagal mengubah status paket."); setMessageError(true); return; }
    await load();
  }

  async function retry(transaction: RenewalTransaction) {
    setRetrying(transaction.id);
    try {
      const response = await fetch("/api/admin/bot-renewals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "retry", id: transaction.id }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Perpanjangan belum dapat dilanjutkan.");
      setMessage("Perpanjangan yang tertunda berhasil diproses.");
      setMessageError(false);
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Perpanjangan belum dapat dilanjutkan.");
      setMessageError(true);
      await load();
    } finally { setRetrying(null); }
  }

  return <main className="admin-page"><div className="admin-container">
    <header className="admin-header"><div><span className="admin-brand">AJRAGAMING</span><h1>Paket Perpanjangan Bot</h1><p>Atur durasi dan harga checkout bot, lalu lacak hasil pembayarannya.</p></div><Link href="/calonpengusahasuksessebelum20tahun/bot-account" className="admin-back"><ArrowLeft size={16}/> KEMBALI KE BOT ACCOUNT</Link></header>
    {message && <p className={`admin-card ${messageError ? "text-amber-200" : "text-emerald-200"}`} role="status">{message}</p>}
    <section className="admin-card">
      <div className="admin-card-header"><div><span>PENGATURAN</span><h2>{editing ? "Edit Paket" : "Tambah Paket"}</h2></div></div>
      <form onSubmit={save} className="grid gap-3 md:grid-cols-2">
        {!editing && <label>Kode unik<input required pattern="[a-z0-9-]+" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} placeholder="contoh: 2-month" /></label>}
        <label>Nama paket<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Nama paket" /></label>
        <label>Durasi (hari)<input required type="number" min="1" value={form.duration_days} onChange={(event) => setForm({ ...form, duration_days: Number(event.target.value) })} /></label>
        <label>Harga (Rp)<input required type="number" min="0" value={form.price} onChange={(event) => setForm({ ...form, price: Number(event.target.value) })} /></label>
        <label>Urutan<input type="number" min="0" value={form.sort_order} onChange={(event) => setForm({ ...form, sort_order: Number(event.target.value) })} /></label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={form.is_active} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} />Paket aktif untuk checkout</label>
        <div className="flex flex-wrap gap-2 md:col-span-2"><button disabled={busy} className="admin-primary-button"><Save size={16}/>{busy ? "MENYIMPAN..." : "SIMPAN PAKET"}</button>{editing && <button type="button" onClick={() => { setEditing(null); setForm(blank); }} className="admin-back">BATAL</button>}</div>
      </form>
    </section>
    <section className="admin-card"><div className="admin-card-header"><div><span>HARGA DARI DATABASE</span><h2>Daftar Paket</h2></div></div>
      {loading ? <p>Memuat paket...</p> : <div className="customer-table-wrapper"><table className="customer-table"><thead><tr><th>Paket</th><th>Durasi</th><th>Harga</th><th>Status</th><th>Aksi</th></tr></thead><tbody>{packages.map((item) => <tr key={item.id}><td><strong>{item.name}</strong><small>{item.code}</small></td><td>{item.duration_days.toLocaleString("id-ID")} hari</td><td>{money(item.price)}</td><td>{item.is_active ? "Aktif" : "Nonaktif"}{item.price <= 0 && <small>Atur harga sebelum mengaktifkan</small>}</td><td><div className="admin-row-actions"><button type="button" onClick={() => edit(item)}>Edit</button><button type="button" onClick={() => void toggle(item)}>{item.is_active ? "Nonaktifkan" : "Aktifkan"}</button></div></td></tr>)}</tbody></table>{!packages.length && <p>Migration paket belum diterapkan.</p>}</div>}
    </section>
    <section className="admin-card"><div className="admin-card-header"><div><span>RIWAYAT CHECKOUT</span><h2>Transaksi Perpanjangan</h2></div></div>
      {loading ? <p>Memuat transaksi...</p> : <div className="customer-table-wrapper"><table className="customer-table"><thead><tr><th>Transaksi / Pembeli</th><th>Bot</th><th>Paket & Total</th><th>Pembayaran</th><th>Perpanjangan</th><th>Waktu</th></tr></thead><tbody>{transactions.map((transaction) => <tr key={transaction.id}><td><strong>{transaction.buyer_name}</strong><small>{transaction.buyer_phone}</small><small>{transaction.id}</small></td><td>{transaction.bots.map((bot) => <div key={`${transaction.id}-${bot.igg_id}`}><strong>{bot.bot_name}</strong><small>IGG {bot.igg_id} · {bot.renewal_status}</small>{bot.failure_message && <small>{bot.failure_message}</small>}{bot.expiry_after && <small>Aktif sampai {date(bot.expiry_after)}</small>}</div>)}</td><td><strong>{transaction.package_name} · {transaction.duration_days} hari</strong><small>{transaction.bot_count} bot × {money(transaction.unit_price)}</small><small>Subtotal {money(transaction.subtotal)} · Diskon {money(transaction.discount)} {transaction.promo_code || ""}</small><strong>{money(transaction.total)}</strong></td><td>{transaction.payment_status}<small>{transaction.paid_at ? `Lunas ${date(transaction.paid_at)}` : ""}</small></td><td>{transaction.renewal_status}{transaction.renewal_status === "partial_failed" && <button type="button" disabled={retrying === transaction.id} onClick={() => void retry(transaction)} className="mt-2 inline-flex items-center gap-2">{retrying === transaction.id ? <Loader2 size={14} className="animate-spin"/> : <RotateCw size={14}/>} Coba proses ulang bot gagal</button>}</td><td>{date(transaction.created_at)}</td></tr>)}</tbody></table>{!transactions.length && <p>Belum ada transaksi perpanjangan.</p>}</div>}
    </section>
  </div></main>;
}
