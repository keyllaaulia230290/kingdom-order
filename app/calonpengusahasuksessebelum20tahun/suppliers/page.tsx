"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";

type Supplier = { supplier: string; is_active: boolean; updated_at: string };
type Voucher = { id: string; code: string; product_code: string; status: "unused" | "used"; reserved_order_id: string | null; used_order_id: string | null; created_at: string; used_at: string | null };
type WorkerStatus = { online: boolean; running: boolean; chromium_status: string; last_seen_at: string | null; current_order_id: string | null };
type Log = { id: string; created_at: string; level: string; message: string; order_id: string | null; supplier_order_code: string | null };
type OldCatOrder = { id: string; order_number: string; product_code: string; player_name: string; guild: string; delivery_status: string; supplier_status: string; supplier_error: string | null; supplier_order_id: string | null; created_at: string };
type Payload = { suppliers: Supplier[]; vouchers: Voucher[]; worker: WorkerStatus; logs: Log[]; orders: OldCatOrder[] };

const date = (value?: string | null) => value ? new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "medium" }) : "-";

export default function SupplierAdminPage() {
  const [data, setData] = useState<Payload | null>(null);
  const [code, setCode] = useState("");
  const [productCode, setProductCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/oldcat", { cache: "no-store" });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || "Gagal memuat data supplier.");
    setData(result.data);
  }, []);

  useEffect(() => {
    let live = true;
    const refresh = () => { void load().catch((reason) => { if (live) setError(reason.message); }); };
    const timer = window.setTimeout(refresh, 0);
    const interval = window.setInterval(refresh, 10000);
    return () => { live = false; window.clearTimeout(timer); window.clearInterval(interval); };
  }, [load]);

  async function send(body: Record<string, unknown>) {
    const response = await fetch("/api/admin/oldcat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.error || "Simpan gagal.");
    await load();
  }

  async function addVoucher(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try { await send({ action: "voucher", code, product_code: productCode }); setCode(""); setProductCode(""); setNotice("Voucher disimpan dengan status Belum."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Gagal menyimpan voucher."); }
    finally { setBusy(false); }
  }

  async function toggle(supplier: Supplier) {
    setBusy(true); setError(""); setNotice("");
    try { await send({ action: "supplier", supplier: supplier.supplier, is_active: !supplier.is_active }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Gagal mengubah supplier."); }
    finally { setBusy(false); }
  }

  return <main className="admin-page"><div className="admin-container">
    <header className="admin-header"><div><span className="admin-brand">AJRAGAMING</span><h1>Supplier Settings</h1><p>Atur supplier pesanan dan pantau worker OldCat.</p></div><a className="admin-back" href="/calonpengusahasuksessebelum20tahun">ADMIN</a></header>
    {error && <p role="alert" className="admin-card">{error}</p>}{notice && <p className="admin-card">{notice}</p>}
    {!data ? <p className="admin-auth-loading">Memuat data supplier...</p> : <>
      <section className="admin-card"><div className="admin-card-header"><div><span>SUPPLIER SETTINGS</span><h2>Supplier</h2></div></div>
        <p>Jika OldCat aktif dan tersedia voucher yang cocok untuk semua paket pesanan, order baru memakai OldCat. Jika stok itu tidak tersedia, order memakai JualanRSS bila aktif. Jika hanya OldCat aktif, voucher yang cocok wajib tersedia sebelum checkout.</p>
        <div className="customer-table-wrapper"><table className="customer-table bot-table"><thead><tr><th>SUPPLIER</th><th>STATUS</th><th>AKSI</th></tr></thead><tbody>{data.suppliers.map((supplier) => <tr key={supplier.supplier}><td><strong>{supplier.supplier === "oldcat" ? "OldCat" : "JualanRSS"}</strong></td><td><span className={`customer-status ${supplier.is_active ? "active" : "expired"}`}>{supplier.is_active ? "AKTIF" : "NONAKTIF"}</span></td><td><button type="button" disabled={busy} onClick={() => void toggle(supplier)}>{supplier.is_active ? "NONAKTIFKAN" : "AKTIFKAN"}</button></td></tr>)}</tbody></table></div>
      </section>

      <section className="admin-card"><div className="admin-card-header"><div><span>OLDCAT VOUCHERS</span><h2>Tambah Voucher</h2></div></div>
        <form className="product-editor" onSubmit={addVoucher}><div className="form-grid"><label>CODE<input required maxLength={100} value={code} onChange={(event) => setCode(event.target.value)} placeholder="LM-ABCD-1234" /></label><label>PAKET<input required maxLength={80} value={productCode} onChange={(event) => setProductCode(event.target.value)} placeholder="44444" /></label></div><button disabled={busy}>{busy ? "MENYIMPAN..." : "TAMBAH VOUCHER"}</button></form>
        <div className="customer-table-wrapper"><table className="customer-table bot-table"><thead><tr><th>CODE</th><th>PAKET</th><th>STATUS</th><th>DITAMBAHKAN</th><th>DIPAKAI</th></tr></thead><tbody>{data.vouchers.map((voucher) => <tr key={voucher.id}><td><strong>{voucher.code}</strong>{voucher.reserved_order_id && <small>Ditahan untuk proses pesanan</small>}</td><td>{voucher.product_code}</td><td><span className={`customer-status ${voucher.status === "used" ? "expired" : "active"}`}>{voucher.status === "used" ? "USED" : "BELUM"}</span></td><td>{date(voucher.created_at)}</td><td>{date(voucher.used_at)}</td></tr>)}{data.vouchers.length === 0 && <tr><td colSpan={5}>Belum ada voucher OldCat.</td></tr>}</tbody></table></div>
      </section>

      <section className="admin-card"><div className="admin-card-header"><div><span>OLDCAT WORKER LOGS</span><h2>Status Worker</h2></div><small>Refresh otomatis setiap 10 detik</small></div>
        <div className="admin-stats"><div className="admin-stat"><small>STATUS WORKER</small><strong>{data.worker.online ? "ONLINE" : "OFFLINE"}</strong></div><div className="admin-stat"><small>PROSES</small><strong>{data.worker.running ? "RUNNING" : "STOPPED"}</strong></div><div className="admin-stat"><small>CHROMIUM</small><strong>{data.worker.chromium_status.toUpperCase()}</strong></div><div className="admin-stat"><small>TERAKHIR AKTIF</small><strong>{date(data.worker.last_seen_at)}</strong></div></div>
        <p>Pesanan sedang diproses: <strong>{data.worker.current_order_id || "Tidak ada"}</strong></p>
        <h3>Log Aktivitas</h3><div className="customer-table-wrapper"><table className="customer-table bot-table"><thead><tr><th>WAKTU</th><th>JENIS</th><th>PESAN</th><th>ID PESANAN</th><th>ORDER CODE</th></tr></thead><tbody>{data.logs.map((log) => <tr key={log.id}><td>{date(log.created_at)}</td><td><span className={`customer-status ${log.level === "ERROR" ? "expired" : log.level === "SUCCESS" ? "active" : "warning"}`}>{log.level}</span></td><td>{log.message}</td><td>{log.order_id || "-"}</td><td>{log.supplier_order_code || "-"}</td></tr>)}{data.logs.length === 0 && <tr><td colSpan={5}>Belum ada log worker.</td></tr>}</tbody></table></div>
      </section>

      <section className="admin-card"><div className="admin-card-header"><div><span>OLDCAT ORDERS</span><h2>Pesanan dan Order Code</h2></div></div><div className="customer-table-wrapper"><table className="customer-table bot-table"><thead><tr><th>ORDER</th><th>PELANGGAN</th><th>PAKET</th><th>STATUS</th><th>ORDER CODE</th><th>ERROR</th></tr></thead><tbody>{data.orders.map((order) => <tr key={order.id}><td><strong>{order.order_number}</strong><small>{order.id}</small></td><td>{order.guild}{order.player_name}</td><td>{order.product_code}</td><td>{order.delivery_status} / {order.supplier_status}</td><td>{order.supplier_order_id || "-"}</td><td>{order.supplier_error || "-"}</td></tr>)}{data.orders.length === 0 && <tr><td colSpan={6}>Belum ada pesanan OldCat.</td></tr>}</tbody></table></div></section>
    </>}
  </div></main>;
}
