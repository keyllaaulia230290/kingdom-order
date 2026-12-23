"use client";

import { useState } from "react";
import Link from "next/link";
import { Search, ArrowLeft, PackageCheck } from "lucide-react";

type TrackResult = {
  order_number: string;
  total: number;
  payment_status: string;
  created_at: string;
  paid_at: string | null;
  orders: Array<{ player_name: string; guild: string; kingdom: number; x: number; y: number; product_code: string; supplier: string; supplier_order_id: string | null; delivery_status: string; supplier_status: string }>;
};

const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);
const date = (value: string | null) => value ? new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }) : "-";

function Status({ value }: { value: string }) {
  const normalized = String(value || "unknown").toLowerCase();
  const color = normalized === "paid" || normalized === "submitted" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" : normalized === "manual_review" || normalized === "failed" ? "border-rose-500/30 bg-rose-500/10 text-rose-300" : "border-amber-500/30 bg-amber-500/10 text-amber-200";
  return <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${color}`}>{normalized.replaceAll("_", " ")}</span>;
}

export default function TrackPage() {
  const [orderNumber, setOrderNumber] = useState("");
  const [result, setResult] = useState<TrackResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function search() {
    setLoading(true); setError(""); setResult(null);
    try {
      const response = await fetch(`/api/track?orderNumber=${encodeURIComponent(orderNumber)}`, { cache: "no-store" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error || "Pesanan tidak ditemukan.");
      setResult(json);
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal mencari pesanan."); }
    finally { setLoading(false); }
  }

  return (
    <main className="min-h-screen bg-[#07111f] px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="inline-flex items-center gap-2 text-sm text-cyan-300 hover:text-white"><ArrowLeft size={16} /> Kembali ke AJRAGAMING</Link>
        <div className="mt-8 rounded-3xl border border-slate-800 bg-[#0d1b2d] p-6 md:p-8">
          <div className="flex items-center gap-3"><PackageCheck className="text-cyan-300" size={30} /><div><p className="text-xs font-bold tracking-[.25em] text-cyan-300">AJRAGAMING</p><h1 className="text-2xl font-black">Lacak Pesanan</h1></div></div>
          <p className="mt-3 text-sm text-slate-400">Masukkan nomor pesanan untuk melihat status pembayaran dan pengiriman RSS.</p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row"><input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === "Enter" && void search()} placeholder="AJR-XXXX-XXXXX" className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-400" /><button onClick={() => void search()} disabled={loading || !orderNumber.trim()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-400 px-5 py-3 font-bold text-slate-950 disabled:opacity-50"><Search size={17} />{loading ? "Mencari..." : "Cari Pesanan"}</button></div>
          {error && <div className="mt-5 rounded-xl border border-rose-900 bg-rose-950/30 p-4 text-sm text-rose-300">{error}</div>}
          {result && <section className="mt-7 space-y-5">
            <div className="rounded-2xl border border-slate-700 bg-slate-950/60 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-slate-500">NOMOR PESANAN</p><p className="mt-1 text-lg font-bold">{result.order_number}</p></div><Status value={result.payment_status} /></div><div className="mt-4 grid gap-3 sm:grid-cols-3"><div><p className="text-xs text-slate-500">Total</p><p className="mt-1 font-semibold">{money(result.total)}</p></div><div><p className="text-xs text-slate-500">Dibuat</p><p className="mt-1 text-sm">{date(result.created_at)}</p></div><div><p className="text-xs text-slate-500">Dibayar</p><p className="mt-1 text-sm">{date(result.paid_at)}</p></div></div></div>
            <div><h2 className="mb-3 font-bold">Detail pengiriman</h2><div className="space-y-3">{result.orders.map((order, index) => <article key={`${order.product_code}-${index}`} className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs text-slate-500">PAKET {order.product_code}</p><h3 className="mt-1 font-bold">{order.player_name} <span className="font-normal text-slate-400">[{order.guild}]</span></h3></div><Status value={order.delivery_status} /></div><div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-400"><span>KD {order.kingdom}</span><span>X: {order.x}</span><span>Y: {order.y}</span></div>{order.supplier === "oldcat" && order.supplier_order_id && <p className="mt-3 text-sm text-cyan-200">Order Code OldCat: <strong>{order.supplier_order_id}</strong></p>}{order.delivery_status === "manual_review" && <p className="mt-3 text-sm text-amber-200">Pesanan sedang diperiksa oleh tim AJRAGAMING. Jangan membuat pesanan ulang sebelum ada konfirmasi.</p>}</article>)}</div></div>
          </section>}
        </div>
      </div>
    </main>
  );
}
