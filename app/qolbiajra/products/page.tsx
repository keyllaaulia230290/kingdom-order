"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Save,
  Trash2,
  Power,
  Loader2,
  PackagePlus,
} from "lucide-react";

type Product = {
  id: string;
  code: string;
  name: string;
  price: number;
  price_kd_1: number | null;
  price_kd_2: number | null;
  price_kd_3: number | null;
  cost_price: number;
  description: string;
  is_active: boolean;
};

type ProductForm = {
  code: string;
  name: string;
  price: number;
  price_kd_1: number | null;
  price_kd_2: number | null;
  price_kd_3: number | null;
  cost_price: number;
  description: string;
  is_active: boolean;
};

const emptyForm: ProductForm = {
  code: "",
  name: "",
  price: 0,
  price_kd_1: null,
  price_kd_2: null,
  price_kd_3: null,
  cost_price: 0,
  description: "",
  is_active: true,
};

const money = (value: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

function normalizeProduct(item: Record<string, unknown>): Product {
  return {
    id: String(item.id ?? ""),
    code: String(item.code ?? ""),
    name: String(item.name ?? ""),
    price: Number(item.price) || 0,
    price_kd_1: item.price_kd_1 == null ? null : Number(item.price_kd_1),
    price_kd_2: item.price_kd_2 == null ? null : Number(item.price_kd_2),
    price_kd_3: item.price_kd_3 == null ? null : Number(item.price_kd_3),
    cost_price: Number(item.cost_price) || 0,
    description: String(item.description ?? ""),
    is_active: item.is_active === true,
  };
}

export default function ProductsPage() {
  const [rows, setRows] = useState<Product[]>([]);
  const [form, setForm] = useState<ProductForm>({ ...emptyForm });

  const [editing, setEditing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [msgType, setMsgType] = useState<"success" | "error">("success");

  const load = useCallback(async () => {
    setLoading(true);

    try {
      const response = await fetch("/api/qolbiajra/products", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Gagal memuat produk.");
      }

      const products = Array.isArray(result.data)
        ? result.data.map((item: Record<string, unknown>) =>
            normalizeProduct(item),
          )
        : [];

      setRows(products);
    } catch (error) {
      setMsg(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat memuat produk.",
      );
      setMsgType("error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function resetForm() {
    setForm({ ...emptyForm });
    setEditing(null);
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) return;

    if (!form.code.trim() || !form.name.trim()) {
      setMsg("Kode dan nama produk wajib diisi.");
      setMsgType("error");
      return;
    }

    if (!Number.isFinite(form.price) || form.price < 0) {
      setMsg("Harga produk tidak valid.");
      setMsgType("error");
      return;
    }

    setBusy(true);
    setMsg("");

    try {
      const payload = {
        code: form.code.trim(),
        name: form.name.trim(),
        price: Number(form.price),
        price_kd_1: form.price_kd_1 == null ? null : Number(form.price_kd_1),
        price_kd_2: form.price_kd_2 == null ? null : Number(form.price_kd_2),
        price_kd_3: form.price_kd_3 == null ? null : Number(form.price_kd_3),
        cost_price: Number(form.cost_price),
        description: form.description.trim(),
        is_active: Boolean(form.is_active),
      };

      const response = await fetch("/api/qolbiajra/products", {
        method: editing ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          editing
            ? {
                id: editing,
                ...payload,
              }
            : payload,
        ),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Gagal menyimpan produk.");
      }

      resetForm();
      await load();

      setMsg("Produk berhasil disimpan.");
      setMsgType("success");
    } catch (error) {
      setMsg(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat menyimpan produk.",
      );
      setMsgType("error");
    } finally {
      setBusy(false);
    }
  }

  function editProduct(product: Product) {
    setEditing(product.id);

    setForm({
      code: product.code || "",
      name: product.name || "",
      price: Number(product.price) || 0,
      price_kd_1: product.price_kd_1 == null ? null : Number(product.price_kd_1),
      price_kd_2: product.price_kd_2 == null ? null : Number(product.price_kd_2),
      price_kd_3: product.price_kd_3 == null ? null : Number(product.price_kd_3),
      cost_price: Number(product.cost_price) || 0,
      description: product.description || "",
      is_active: product.is_active === true,
    });

    setMsg("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  async function toggleProduct(product: Product) {
    if (actionId) return;

    setActionId(product.id);
    setMsg("");

    try {
      const response = await fetch("/api/qolbiajra/products", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: product.id,
          is_active: !product.is_active,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Gagal mengubah status produk.");
      }

      await load();

      setMsg(
        product.is_active
          ? "Produk berhasil dinonaktifkan."
          : "Produk berhasil diaktifkan.",
      );

      setMsgType("success");
    } catch (error) {
      setMsg(
        error instanceof Error
          ? error.message
          : "Gagal mengubah status produk.",
      );
      setMsgType("error");
    } finally {
      setActionId(null);
    }
  }

  async function removeProduct(product: Product) {
    if (actionId) return;

    const confirmed = window.confirm(
      `Apakah kamu yakin ingin menghapus ${product.name}?`,
    );

    if (!confirmed) return;

    setActionId(product.id);
    setMsg("");

    try {
      const response = await fetch(
        `/api/qolbiajra/products?id=${encodeURIComponent(product.id)}`,
        {
          method: "DELETE",
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Gagal menghapus produk.");
      }

      if (editing === product.id) {
        resetForm();
      }

      await load();

      setMsg("Produk berhasil dihapus.");
      setMsgType("success");
    } catch (error) {
      setMsg(
        error instanceof Error ? error.message : "Gagal menghapus produk.",
      );
      setMsgType("error");
    } finally {
      setActionId(null);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white md:p-8">
      <div className="mx-auto max-w-6xl">
        <Link
          href="/qolbiajra"
          className="mb-6 inline-flex items-center gap-2 text-cyan-300 hover:text-cyan-200"
        >
          <ArrowLeft size={18} />
          Kembali ke dashboard
        </Link>

        <div className="mb-6">
          <h1 className="text-3xl font-bold">Manajemen Produk & Harga</h1>

          <p className="mt-2 text-slate-400">
            Harga di sini akan digunakan server saat checkout.
          </p>
        </div>

        {msg && (
          <div
            className={`mb-5 rounded-xl border p-4 text-sm ${
              msgType === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-red-500/30 bg-red-500/10 text-red-300"
            }`}
          >
            {msg}
          </div>
        )}

        <form
          onSubmit={save}
          className="mb-8 grid gap-4 rounded-2xl border border-slate-700 bg-slate-900 p-5 md:grid-cols-2"
        >
          <div className="md:col-span-2 flex items-center gap-2">
            <PackagePlus className="text-cyan-300" size={22} />

            <h2 className="text-lg font-semibold">
              {editing ? "Edit produk" : "Tambah produk"}
            </h2>
          </div>

          <label className="block text-sm text-slate-300">
            Kode produk
            <input
              required
              type="text"
              placeholder="Contoh: 44444"
              value={form.code}
              disabled={Boolean(editing)}
              onChange={(e) =>
                setForm((current) => ({
                  ...current,
                  code: e.target.value,
                }))
              }
              className="mt-2 w-full rounded-lg bg-slate-800 p-3 text-white disabled:opacity-50"
            />
          </label>

          <label className="block text-sm text-slate-300">
            Nama produk
            <input
              required
              type="text"
              placeholder="Nama produk"
              value={form.name}
              onChange={(e) =>
                setForm((current) => ({
                  ...current,
                  name: e.target.value,
                }))
              }
              className="mt-2 w-full rounded-lg bg-slate-800 p-3 text-white"
            />
          </label>

          <label className="block text-sm text-slate-300">
            Harga (Rupiah)
            <input
              required
              type="number"
              min="0"
              step="1"
              placeholder="Harga produk"
              value={form.price}
              onChange={(e) =>
                setForm((current) => ({
                  ...current,
                  price: e.target.value === "" ? 0 : Number(e.target.value),
                }))
              }
              className="mt-2 w-full rounded-lg bg-slate-800 p-3 text-white"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:col-span-2">
            {([['price_kd_1','Harga KD 1–1959'],['price_kd_2','Harga KD 1960–1999'],['price_kd_3','Harga KD 2001–2011']] as const).map(([key,label]) => <label key={key} className="block text-sm text-slate-300">{label}<input type="number" min="0" step="1" placeholder="Kosong = pakai harga dasar" value={form[key] ?? ''} onChange={(e)=>setForm((current)=>({...current,[key]:e.target.value===''?null:Number(e.target.value)}))} className="mt-2 w-full rounded-lg bg-slate-800 p-3 text-white" /></label>)}
          </div>

          <label className="block text-sm text-slate-300">
            HPP / Modal per order (Rupiah)
            <input required type="number" min="0" step="1" placeholder="Modal produk" value={form.cost_price}
              onChange={(e) => setForm((current) => ({ ...current, cost_price: e.target.value === "" ? 0 : Number(e.target.value) }))}
              className="mt-2 w-full rounded-lg bg-slate-800 p-3 text-white" />
          </label>

          <label className="block text-sm text-slate-300">
            Deskripsi
            <input
              type="text"
              placeholder="Deskripsi produk"
              value={form.description}
              onChange={(e) =>
                setForm((current) => ({
                  ...current,
                  description: e.target.value,
                }))
              }
              className="mt-2 w-full rounded-lg bg-slate-800 p-3 text-white"
            />
          </label>

          <label className="flex cursor-pointer items-center gap-3 text-sm md:col-span-2">
            <input
              type="checkbox"
              checked={form.is_active}
              onChange={(e) =>
                setForm((current) => ({
                  ...current,
                  is_active: e.target.checked,
                }))
              }
              className="h-5 w-5 accent-emerald-400"
            />

            <span>Produk aktif</span>
          </label>

          <div className="flex flex-wrap gap-2 md:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-600 px-5 py-3 font-semibold hover:bg-cyan-500 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 size={17} className="animate-spin" />
              ) : (
                <Save size={17} />
              )}

              {busy ? "Menyimpan..." : "Simpan"}
            </button>

            {editing && (
              <button
                type="button"
                onClick={resetForm}
                disabled={busy}
                className="rounded-lg bg-slate-700 px-5 py-3 hover:bg-slate-600"
              >
                Batal
              </button>
            )}
          </div>
        </form>

        <div className="overflow-x-auto rounded-2xl border border-slate-700">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-slate-800 text-slate-300">
              <tr>
                <th className="p-4">Produk</th>
                <th className="p-4">Kode</th>
                <th className="p-4">Harga KD 1 / 2 / 3</th>
                <th className="p-4">HPP</th>
                <th className="p-4">Status</th>
                <th className="p-4">Aksi</th>
              </tr>
            </thead>

            <tbody>
              {rows.map((product) => (
                <tr key={product.id} className="border-t border-slate-800">
                  <td className="p-4">
                    <b>{product.name}</b>

                    <div className="mt-1 text-xs text-slate-400">
                      {product.description || "-"}
                    </div>
                  </td>

                  <td className="p-4">{product.code}</td>

                  <td className="p-4 font-semibold">{money(product.price_kd_1 ?? product.price)} / {money(product.price_kd_2 ?? product.price)} / {money(product.price_kd_3 ?? product.price)}</td>
                  <td className="p-4">{money(product.cost_price)}</td>

                  <td className="p-4">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        product.is_active
                          ? "bg-emerald-500/10 text-emerald-300"
                          : "bg-red-500/10 text-red-300"
                      }`}
                    >
                      {product.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                  </td>

                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => editProduct(product)}
                        className="rounded-lg bg-blue-700 px-3 py-2 hover:bg-blue-600"
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        title="Aktif/nonaktif"
                        disabled={actionId !== null}
                        onClick={() => void toggleProduct(product)}
                        className="rounded-lg bg-slate-700 p-2 hover:bg-slate-600 disabled:opacity-50"
                      >
                        {actionId === product.id ? (
                          <Loader2 size={16} className="animate-spin" />
                        ) : (
                          <Power size={16} />
                        )}
                      </button>

                      <button
                        type="button"
                        title="Hapus"
                        disabled={actionId !== null}
                        onClick={() => void removeProduct(product)}
                        className="rounded-lg bg-red-900 p-2 hover:bg-red-800 disabled:opacity-50"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {loading && (
            <div className="flex items-center justify-center gap-2 p-8 text-slate-400">
              <Loader2 size={18} className="animate-spin" />
              Memuat produk...
            </div>
          )}

          {!loading && rows.length === 0 && (
            <p className="p-8 text-center text-slate-400">Belum ada produk.</p>
          )}
        </div>

        <p className="mt-4 text-xs text-slate-500">
          Total produk: {rows.length}
        </p>
      </div>
    </main>
  );
}
