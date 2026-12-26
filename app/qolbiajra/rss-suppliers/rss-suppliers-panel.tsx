"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CircleAlert, LoaderCircle, Plus, RefreshCw, Save, Search, Trash2 } from "lucide-react";

type Supplier = { supplier: "jualanrss" | "oldcat" | "winkyshop"; is_active: boolean; maintenance_mode: boolean; updated_at: string };
type Product = { id: string; service_code: "fast" | "slow"; code: string; name: string; description: string; price: number; is_active: boolean; sort_order: number };
type Voucher = { id: string; supplier: "oldcat" | "winkyshop"; code: string; product_code: string; status: string; reserved_order_id: string | null; used_order_id: string | null; created_at: string; used_at: string | null };
type Worker = { online: boolean; running: boolean; chromium_status: string; last_seen_at: string | null; current_order_id: string | null };
type Data = { suppliers: Supplier[]; products: Product[]; vouchers: Voucher[]; workers: Record<string, Worker>; logs: Array<Record<string, unknown>>; voucherStock: Record<string, number>; counts: Record<string, { processing: number; successful: number; manualReview: number }> };
const emptyProduct = (service: "fast" | "slow"): Omit<Product, "id"> => ({ service_code: service, code: "", name: "", description: "", price: 1, is_active: true, sort_order: 0 });
const money = (value: number) => `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
const stamp = (value?: string | null) => value ? new Date(value).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "Belum ada heartbeat";

export default function RssSuppliersPanel() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [serviceTab, setServiceTab] = useState<"fast" | "slow">("fast");
  const [voucherTab, setVoucherTab] = useState<"winkyshop" | "oldcat">("winkyshop");
  const [productDraft, setProductDraft] = useState(emptyProduct("fast"));
  const [editingProduct, setEditingProduct] = useState<string | null>(null);
  const [voucherDraft, setVoucherDraft] = useState({ supplier: "winkyshop" as "oldcat" | "winkyshop", code: "", product_code: "" });
  const [voucherSearch, setVoucherSearch] = useState("");
  const [voucherStatus, setVoucherStatus] = useState("all");
  const [voucherProduct, setVoucherProduct] = useState("all");
  const [termsTitle, setTermsTitle] = useState("BACA! BACA! BACA! BACA!");
  const [termsItems, setTermsItems] = useState(["Pastikan seluruh informasi akun dan lokasi pengiriman sudah benar.", "Periksa nama castle, guild, Kingdom, X, dan Y sebelum melakukan pembayaran.", "Kesalahan informasi pengiriman yang diberikan pembeli merupakan tanggung jawab pembeli.", "Tidak ada refund untuk kesalahan informasi pengiriman yang disebabkan oleh pembeli."]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ search: voucherSearch, status: voucherStatus, product: voucherProduct === "all" ? "" : voucherProduct });
      const response = await fetch(`/api/admin/rss-suppliers?${query}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Gagal memuat supplier.");
      setData(result as Data);
      const termsResponse = await fetch("/api/rss/catalog", { cache: "no-store" });
      const termsResult = await termsResponse.json();
      if (termsResponse.ok && termsResult.terms) {
        setTermsTitle(String(termsResult.terms.title || "BACA! BACA! BACA! BACA!"));
        if (Array.isArray(termsResult.terms.items)) setTermsItems(termsResult.terms.items.map(String));
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Gagal memuat supplier."); }
    finally { setLoading(false); }
  }, [voucherProduct, voucherSearch, voucherStatus]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  async function mutate(body: Record<string, unknown>, method = "POST") {
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/admin/rss-suppliers", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Perubahan gagal disimpan.");
      await load();
      setMessage("Perubahan berhasil disimpan.");
      return true;
    } catch (error) { setMessage(error instanceof Error ? error.message : "Perubahan gagal disimpan."); return false; }
    finally { setSaving(false); }
  }

  function supplierSettings(key: string) { return data?.suppliers.find((item) => item.supplier === key) || { supplier: key as Supplier["supplier"], is_active: false, maintenance_mode: false, updated_at: "" }; }
  function updateSettings(supplier: Supplier, patch: Partial<Supplier>) { return mutate({ action: "supplier", supplier: supplier.supplier, ...patch }); }
  async function saveProduct(event: React.FormEvent) {
    event.preventDefault();
    const ok = await mutate({ action: "product", product: { ...productDraft, price: Number(productDraft.price), sort_order: Number(productDraft.sort_order), ...(editingProduct ? { id: editingProduct } : {}) } });
    if (ok) { setProductDraft(emptyProduct(serviceTab)); setEditingProduct(null); }
  }
  async function addVoucher(event: React.FormEvent) {
    event.preventDefault();
    const ok = await mutate({ action: "voucher", ...voucherDraft });
    if (ok) setVoucherDraft({ ...voucherDraft, code: "" });
  }
  async function saveTerms() { await mutate({ action: "terms", title: termsTitle, items: termsItems }); }
  const serviceProducts = (data?.products || []).filter((item) => item.service_code === serviceTab);
  const shownVouchers = (data?.vouchers || []).filter((item) => item.supplier === voucherTab);
  const voucherProducts = (data?.products || []).filter((item) => item.service_code === (voucherTab === "winkyshop" ? "fast" : "slow") && item.is_active);
  const supplierCards = ["winkyshop", "oldcat", "jualanrss"] as const;
  const labels = { winkyshop: "WinkyShop", oldcat: "OldCat", jualanrss: "JualanRSS" };

  return <main className="min-h-screen bg-[#07111f] p-4 text-slate-100 md:p-8"><div className="mx-auto max-w-7xl">
    <div className="mb-7 flex flex-wrap items-center justify-between gap-4"><div><Link href="/qolbiajra" className="mb-4 inline-flex items-center gap-2 text-cyan-300"><ArrowLeft size={17} /> Kembali ke dashboard</Link><h1 className="text-3xl font-black">RSS Suppliers</h1><p className="mt-1 text-sm text-slate-400">Status supplier, paket layanan, voucher, worker, dan ketentuan checkout.</p></div><button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-3 text-sm"><RefreshCw size={16} /> Muat ulang</button></div>
    {message && <p className="mb-5 rounded-xl border border-cyan-900 bg-cyan-950/30 p-3 text-sm text-cyan-100">{message}</p>}
    {loading && !data ? <div className="flex min-h-48 items-center justify-center gap-3 text-slate-400"><LoaderCircle className="animate-spin" /> Memuat data...</div> : <>
      <section className="mb-7 grid gap-4 lg:grid-cols-3">{supplierCards.map((key) => {
        const setting = supplierSettings(key);
        const worker = data?.workers?.[key] || null;
        const count = data?.counts?.[key] || { processing: 0, successful: 0, manualReview: 0 };
        const lastError = data?.logs.find((log) => log.supplier === key && log.level === "ERROR");
        return <article key={key} className="rounded-2xl border border-slate-800 bg-[#0d1b2d] p-5">
          <div className="flex items-start justify-between gap-4"><div><p className="text-xs uppercase tracking-[.2em] text-slate-500">Supplier</p><h2 className="mt-1 text-xl font-bold">{labels[key]}</h2></div><span className={`rounded-full px-3 py-1 text-xs font-bold ${setting.is_active ? "bg-emerald-950 text-emerald-300" : "bg-slate-800 text-slate-400"}`}>{setting.is_active ? "Online" : "Nonaktif"}</span></div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs"><p className="rounded-lg bg-slate-900 p-3">Maintenance <b className="mt-1 block text-white">{setting.maintenance_mode ? "Aktif" : "Tidak aktif"}</b></p><p className="rounded-lg bg-slate-900 p-3">Worker <b className="mt-1 block text-white">{worker ? worker.online ? worker.chromium_status : "Offline" : "Tidak dipantau"}</b></p><p className="rounded-lg bg-slate-900 p-3">Heartbeat terakhir <b className="mt-1 block text-white">{stamp(worker?.last_seen_at)}</b></p><p className="rounded-lg bg-slate-900 p-3">Stok voucher <b className="mt-1 block text-white">{key === "oldcat" || key === "winkyshop" ? data?.voucherStock?.[key] || 0 : "-"}</b></p><p className="rounded-lg bg-slate-900 p-3">Sedang diproses <b className="mt-1 block text-white">{count.processing}</b></p><p className="rounded-lg bg-slate-900 p-3">Berhasil diteruskan <b className="mt-1 block text-white">{count.successful}</b></p><p className="rounded-lg bg-slate-900 p-3">Manual Review <b className="mt-1 block text-white">{count.manualReview}</b></p></div>
          {lastError && <p className="mt-3 rounded-lg border border-red-900/50 bg-red-950/20 p-3 text-xs text-red-200"><b>Error terakhir:</b> {String(lastError.message || "")}</p>}
          <div className="mt-4 flex flex-wrap gap-2"><button disabled={saving} onClick={() => void updateSettings(setting, { is_active: !setting.is_active })} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold">{setting.is_active ? "Nonaktifkan" : "Aktifkan"}</button><button disabled={saving} onClick={() => void updateSettings(setting, { maintenance_mode: !setting.maintenance_mode })} className={`rounded-lg px-3 py-2 text-xs font-bold ${setting.maintenance_mode ? "bg-emerald-800" : "bg-amber-900"}`}>{setting.maintenance_mode ? "Matikan maintenance" : "Aktifkan maintenance"}</button></div>
          {key === "jualanrss" && <p className="mt-3 text-xs leading-5 text-amber-200">Nonaktif sementara. Riwayat dan konfigurasi tetap dipertahankan.</p>}
        </article>;
      })}</section>

      <section className="mb-7 rounded-2xl border border-slate-800 bg-[#0d1b2d] p-5"><div className="mb-4"><h2 className="text-xl font-bold">Produk RSS FAST dan RSS SLOW</h2><p className="mt-1 text-sm text-slate-400">Harga dan daftar paket setiap layanan dikelola terpisah.</p></div>
        <div className="mb-4 flex gap-2"><button onClick={() => { setServiceTab("fast"); setProductDraft(emptyProduct("fast")); setEditingProduct(null); }} className={`rounded-lg px-4 py-2 text-sm font-bold ${serviceTab === "fast" ? "bg-cyan-400 text-slate-950" : "bg-slate-800"}`}>RSS FAST</button><button onClick={() => { setServiceTab("slow"); setProductDraft(emptyProduct("slow")); setEditingProduct(null); }} className={`rounded-lg px-4 py-2 text-sm font-bold ${serviceTab === "slow" ? "bg-cyan-400 text-slate-950" : "bg-slate-800"}`}>RSS SLOW</button></div>
        <form onSubmit={saveProduct} className="mb-5 grid gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 md:grid-cols-2"><input required placeholder="Kode paket" value={productDraft.code} onChange={(event) => setProductDraft({ ...productDraft, code: event.target.value })} className="rounded-lg bg-slate-800 p-3"/><input required placeholder="Nama produk" value={productDraft.name} onChange={(event) => setProductDraft({ ...productDraft, name: event.target.value })} className="rounded-lg bg-slate-800 p-3"/><input required type="number" min="1" value={productDraft.price} onChange={(event) => setProductDraft({ ...productDraft, price: Number(event.target.value) })} placeholder="Harga jual" className="rounded-lg bg-slate-800 p-3"/><input type="number" value={productDraft.sort_order} onChange={(event) => setProductDraft({ ...productDraft, sort_order: Number(event.target.value) })} placeholder="Urutan" className="rounded-lg bg-slate-800 p-3"/><input placeholder="Deskripsi produk" value={productDraft.description} onChange={(event) => setProductDraft({ ...productDraft, description: event.target.value })} className="rounded-lg bg-slate-800 p-3 md:col-span-2"/><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={productDraft.is_active} onChange={(event) => setProductDraft({ ...productDraft, is_active: event.target.checked })}/> Produk aktif</label><div className="flex gap-2"><button disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-3 font-bold text-slate-950"><Save size={16}/>{editingProduct ? "Simpan perubahan" : "Tambah produk"}</button>{editingProduct && <button type="button" onClick={() => { setEditingProduct(null); setProductDraft(emptyProduct(serviceTab)); }} className="rounded-lg bg-slate-700 px-4">Batal</button>}</div></form>
        <div className="overflow-x-auto rounded-xl border border-slate-800"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-slate-900 text-slate-400"><tr><th className="p-3">Paket</th><th className="p-3">Harga</th><th className="p-3">Deskripsi</th><th className="p-3">Status</th><th className="p-3">Urutan</th><th className="p-3">Aksi</th></tr></thead><tbody>{serviceProducts.map((product) => <tr key={product.id} className="border-t border-slate-800"><td className="p-3"><b>{product.name}</b><small className="block text-slate-500">{product.code}</small></td><td className="p-3">{money(product.price)}</td><td className="max-w-xs p-3 text-slate-400">{product.description || "-"}</td><td className="p-3">{product.is_active ? "Aktif" : "Nonaktif"}</td><td className="p-3">{product.sort_order}</td><td className="p-3"><div className="flex gap-2"><button onClick={() => { setEditingProduct(product.id); setProductDraft({ ...product }); }} className="rounded bg-blue-800 px-3 py-2">Edit</button><button title="Nonaktifkan produk" onClick={() => void mutate({ action: "product-delete", id: product.id }, "PATCH")} className="rounded bg-red-950 p-2 text-red-300"><Trash2 size={15}/></button></div></td></tr>)}</tbody></table>{!serviceProducts.length && <p className="p-5 text-slate-400">Belum ada produk layanan.</p>}</div>
      </section>

      <section className="mb-7 rounded-2xl border border-slate-800 bg-[#0d1b2d] p-5"><div className="mb-4"><h2 className="text-xl font-bold">Voucher supplier</h2><p className="mt-1 text-sm text-slate-400">Kode voucher, status, dan riwayat tetap terpisah untuk setiap supplier.</p></div>
        <div className="mb-4 flex flex-wrap gap-2"><button onClick={() => { setVoucherTab("winkyshop"); setVoucherDraft({ supplier: "winkyshop", code: "", product_code: "" }); }} className={`rounded-lg px-4 py-2 text-sm font-bold ${voucherTab === "winkyshop" ? "bg-cyan-400 text-slate-950" : "bg-slate-800"}`}>WinkyShop Voucher</button><button onClick={() => { setVoucherTab("oldcat"); setVoucherDraft({ supplier: "oldcat", code: "", product_code: "" }); }} className={`rounded-lg px-4 py-2 text-sm font-bold ${voucherTab === "oldcat" ? "bg-cyan-400 text-slate-950" : "bg-slate-800"}`}>OldCat Voucher</button></div>
        <form onSubmit={addVoucher} className="mb-5 grid gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 md:grid-cols-[1fr_1fr_auto]"><input required value={voucherDraft.code} onChange={(event) => setVoucherDraft({ ...voucherDraft, code: event.target.value })} placeholder="Voucher code" className="rounded-lg bg-slate-800 p-3"/><select required value={voucherDraft.product_code} onChange={(event) => setVoucherDraft({ ...voucherDraft, product_code: event.target.value })} className="rounded-lg bg-slate-800 p-3"><option value="">Pilih kode paket</option>{voucherProducts.map((product) => <option key={product.id} value={product.code}>{product.code} — {product.name}</option>)}</select><button disabled={saving || !voucherProducts.length} className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-3 font-bold text-slate-950"><Plus size={16}/> Tambah voucher</button></form>
        <div className="mb-3 grid gap-2 md:grid-cols-3"><label className="relative"><Search size={16} className="absolute left-3 top-3.5 text-slate-500"/><input value={voucherSearch} onChange={(event) => setVoucherSearch(event.target.value)} placeholder="Cari kode voucher / paket" className="w-full rounded-lg bg-slate-900 py-3 pl-9 pr-3 text-sm"/></label><select value={voucherStatus} onChange={(event) => setVoucherStatus(event.target.value)} className="rounded-lg bg-slate-900 p-3 text-sm"><option value="all">Semua status</option><option value="unused">Belum digunakan</option><option value="reserved">Reserved</option><option value="used">Used</option><option value="manual_review">Manual Review</option></select><select value={voucherProduct} onChange={(event) => setVoucherProduct(event.target.value)} className="rounded-lg bg-slate-900 p-3 text-sm"><option value="all">Semua paket</option>{voucherProducts.map((item) => <option key={item.id} value={item.code}>{item.code}</option>)}</select></div>
        <div className="overflow-x-auto rounded-xl border border-slate-800"><table className="w-full min-w-[800px] text-left text-sm"><thead className="bg-slate-900 text-slate-400"><tr><th className="p-3">Voucher Code</th><th className="p-3">Kode Paket</th><th className="p-3">Status</th><th className="p-3">Ditambahkan</th><th className="p-3">Digunakan</th><th className="p-3">Order terkait</th><th className="p-3">Aksi</th></tr></thead><tbody>{shownVouchers.map((voucher) => <tr key={`${voucher.supplier}-${voucher.id}`} className="border-t border-slate-800"><td className="p-3 font-mono">{voucher.code}</td><td className="p-3">{voucher.product_code}</td><td className="p-3">{voucher.status === "unused" ? "Belum digunakan" : voucher.status === "reserved" ? "Reserved" : voucher.status === "used" ? "Used" : "Manual Review"}</td><td className="p-3">{stamp(voucher.created_at)}</td><td className="p-3">{stamp(voucher.used_at)}</td><td className="p-3 font-mono text-xs">{voucher.used_order_id || voucher.reserved_order_id || "-"}</td><td className="p-3"><div className="flex gap-2"><button disabled={voucher.status !== "unused"} onClick={() => { const code = window.prompt("Voucher code", voucher.code); const product_code = window.prompt("Kode paket", voucher.product_code); if (code && product_code) void mutate({ action: "voucher-edit", supplier: voucher.supplier, id: voucher.id, code, product_code }, "PATCH"); }} className="rounded bg-blue-800 px-3 py-2 disabled:opacity-30">Edit</button><button onClick={() => { if (window.confirm("Hapus voucher? Riwayat transaksi akan tetap dipertahankan.")) void mutate({ action: "voucher-delete", supplier: voucher.supplier, id: voucher.id }, "PATCH"); }} className="rounded bg-red-950 p-2 text-red-300"><Trash2 size={15}/></button></div></td></tr>)}</tbody></table>{!shownVouchers.length && <p className="p-5 text-slate-400">Tidak ada voucher yang cocok dengan filter.</p>}</div>
      </section>

      <section className="mb-7 rounded-2xl border border-slate-800 bg-[#0d1b2d] p-5"><div className="mb-4 flex items-start gap-3"><CircleAlert className="mt-1 text-amber-300"/><div><h2 className="text-xl font-bold">Syarat dan ketentuan checkout</h2><p className="mt-1 text-sm text-slate-400">Perubahan tampil pada pop-up sebelum pemilihan paket.</p></div></div><label className="mb-3 block text-sm">Judul pop-up<input value={termsTitle} onChange={(event) => setTermsTitle(event.target.value)} className="mt-2 w-full rounded-lg bg-slate-900 p-3"/></label>{termsItems.map((item, index) => <label key={index} className="mb-2 block text-sm">Syarat {index + 1}<input value={item} onChange={(event) => setTermsItems(termsItems.map((value, itemIndex) => itemIndex === index ? event.target.value : value))} className="mt-2 w-full rounded-lg bg-slate-900 p-3"/></label>)}<button disabled={saving} onClick={() => void saveTerms()} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-5 py-3 font-bold text-slate-950"><Save size={16}/> Simpan syarat</button></section>

      <section className="rounded-2xl border border-slate-800 bg-[#0d1b2d] p-5"><h2 className="mb-4 text-xl font-bold">Worker Logs</h2><div className="max-h-96 space-y-2 overflow-auto">{(data?.logs || []).map((log) => <article key={`${log.supplier}-${String(log.id)}`} className="rounded-lg bg-slate-950/80 p-3"><div className="flex justify-between gap-3 text-xs"><b className={log.level === "ERROR" ? "text-red-300" : log.level === "SUCCESS" ? "text-emerald-300" : "text-cyan-300"}>{String(log.supplier || "").toUpperCase()} · {String(log.level)}</b><span className="text-slate-500">{stamp(String(log.created_at || ""))}</span></div><p className="mt-1 text-sm text-slate-200">{String(log.message || "")}</p>{Boolean(log.order_id) ? <small className="text-slate-500">Order: {String(log.order_id)}</small> : null}</article>)}{!data?.logs?.length && <p className="text-slate-400">Belum ada log.</p>}</div></section>
      {saving && <div className="fixed bottom-4 right-4 flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-3 font-bold text-slate-950"><LoaderCircle className="animate-spin" size={17}/> Menyimpan</div>}
    </>}
  </div></main>;
}
