"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

type Product = { id: string; slug: string; name: string; category: string; description: string; image_url: string; price_label: string; is_active: boolean; is_popular: boolean; sort_order: number; target_url: string | null };
type Draft = Omit<Product, "id">;
const empty: Draft = { slug: "", name: "", category: "", description: "", image_url: "", price_label: "Hubungi admin", is_active: true, is_popular: true, sort_order: 0, target_url: null };

export default function HomepageProducts() {
  const [rows, setRows] = useState<Product[]>([]);
  const [draft, setDraft] = useState<Draft>(empty);
  const [editing, setEditing] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const response = await fetch("/api/admin/catalog", { cache: "no-store" });
    const json = await response.json();
    if (!response.ok) throw new Error(json.error || "Gagal memuat katalog.");
    setRows(json.data || []);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load().catch((error: Error) => setMessage(error.message)); }, 0); return () => window.clearTimeout(timer); }, [load]);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/admin/catalog", { method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...draft, id: editing || undefined }) });
    const json = await response.json();
    if (!response.ok) { setMessage(json.error || "Gagal menyimpan produk."); return; }
    setDraft(empty); setEditing(""); setMessage("Produk tersimpan."); await load();
  }
  async function remove(product: Product) {
    if (!window.confirm(`Hapus ${product.name} dari katalog?`)) return;
    const response = await fetch("/api/admin/catalog", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: product.id }) });
    if (!response.ok) { const json = await response.json(); setMessage(json.error || "Gagal menghapus produk."); return; }
    await load();
  }
  const fields = [["slug", "Slug"], ["name", "Judul"], ["category", "Kategori / label"], ["image_url", "URL gambar"], ["target_url", "Link tujuan"], ["price_label", "Label harga"]] as const;
  return <main className="min-h-screen bg-slate-950 p-4 text-white md:p-8"><div className="mx-auto max-w-5xl"><Link href="/qolbiajra" className="text-cyan-300">← Dashboard</Link><h1 className="my-5 text-3xl font-bold">Pengaturan Produk Populer</h1><p className="mb-5 text-slate-300">Kelola judul, deskripsi, gambar, link, status, dan urutan produk homepage.</p>{message && <p role="status" className="mb-4 rounded-lg bg-slate-800 p-3">{message}</p>}<form onSubmit={save} className="mb-8 grid gap-3 rounded-xl border border-slate-700 bg-slate-900 p-4 md:grid-cols-2">{fields.map(([key, label]) => <label key={key} className="grid gap-1 text-sm">{label}<input required={key !== "target_url"} value={draft[key] || ""} onChange={event => setDraft({ ...draft, [key]: event.target.value })} className="rounded bg-slate-800 p-2" /></label>)}<label className="grid gap-1 text-sm md:col-span-2">Deskripsi<textarea value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} className="rounded bg-slate-800 p-2" /></label><label>Urutan<input type="number" value={draft.sort_order} onChange={event => setDraft({ ...draft, sort_order: Number(event.target.value) })} className="ml-2 rounded bg-slate-800 p-2" /></label><div className="flex items-center gap-5"><label><input type="checkbox" checked={draft.is_popular} onChange={event => setDraft({ ...draft, is_popular: event.target.checked })} /> Tampil di populer</label><label><input type="checkbox" checked={draft.is_active} onChange={event => setDraft({ ...draft, is_active: event.target.checked })} /> Aktif</label></div><button className="rounded-lg bg-cyan-700 p-3 font-bold md:col-span-2">{editing ? "Simpan perubahan" : "Tambah produk"}</button></form><div className="grid gap-3">{rows.map(product => <article key={product.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-700 bg-slate-900 p-4"><div><b>{product.name}</b><p className="text-sm text-slate-400">{product.category} · urutan {product.sort_order} · {product.is_popular ? "Populer" : "Tidak tampil"} · {product.is_active ? "Aktif" : "Nonaktif"}</p></div><div className="flex gap-2"><button onClick={() => { setEditing(product.id); setDraft({ ...product, target_url: product.target_url || null }); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="rounded bg-slate-700 px-3 py-2">Edit</button><button onClick={() => void remove(product)} className="rounded bg-rose-900 px-3 py-2">Hapus</button></div></article>)}</div></div></main>;
}
