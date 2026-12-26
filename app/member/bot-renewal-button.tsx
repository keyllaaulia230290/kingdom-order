"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

type Plan = { id: string; name: string; price: number; duration_days: number };
type Checkout = { renewalId: string; packageName: string; amount: number; paymentTotal: number; paymentUrl: string };
type Quote = { subtotal: number; discount: number; total: number; promoCode: string | null };
const money = (value: number) => `Rp ${Math.round(Number(value) || 0).toLocaleString("id-ID")}`;

export default function BotRenewalButton({ botId, botName }: { botId: string; botName: string }) {
  const [open, setOpen] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planId, setPlanId] = useState("");
  const [promo, setPromo] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingPlans, setLoadingPlans] = useState(false);
  const selected = plans.find((item) => item.id === planId);

  useEffect(() => {
    if (!checkout) return;
    let alive = true;
    const check = async () => {
      try {
        const response = await fetch(`/api/member/bot-renewal?id=${checkout.renewalId}`, { cache: "no-store" });
        const result = await response.json();
        if (!alive) return;
        if (result.payment_status === "paid") {
          setStatus("Pembayaran terverifikasi. Masa aktif bot berhasil diperpanjang.");
          window.setTimeout(() => window.location.reload(), 1600);
        } else if (result.payment_status === "expired" || result.payment_status === "failed") setStatus("Transaksi berakhir. Tutup lalu buat transaksi baru.");
        else setStatus("Menunggu pembayaran terverifikasi...");
      } catch { if (alive) setStatus("Status pembayaran sedang diperiksa."); }
    };
    void check();
    const timer = window.setInterval(() => { void check(); }, 5000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [checkout]);

  async function openRenewal() {
    setOpen(true);
    setStatus("");
    setCheckout(null);
    setLoadingPlans(true);
    try {
      const response = await fetch("/api/bot-renewal", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Paket perpanjangan gagal dimuat.");
      const available = Array.isArray(result.packages) ? result.packages as Plan[] : [];
      setPlans(available);
      setPlanId(available[0]?.id || "");
      setQuote(null);
      if (!available.length) setStatus("Paket perpanjangan aktif belum tersedia.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Paket perpanjangan gagal dimuat.");
    } finally { setLoadingPlans(false); }
  }

  async function applyPromo() {
    if (!selected) return;
    setBusy(true);
    setStatus("Memeriksa paket dan kode promo...");
    try {
      const response = await fetch("/api/bot/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ packageId: selected.id, promo: promo.trim() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Promo tidak dapat digunakan.");
      setQuote(result as Quote);
      setStatus(result.promoCode ? `Kode ${result.promoCode} berhasil diterapkan.` : "Harga paket diperbarui.");
    } catch (error) {
      setQuote(null);
      setStatus(error instanceof Error ? error.message : "Gagal memeriksa promo.");
    } finally { setBusy(false); }
  }

  async function submit() {
    if (!selected) return;
    setBusy(true);
    setStatus("Memvalidasi transaksi dan membuat QRIS...");
    try {
      const response = await fetch("/api/member/bot-renewal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ botId, packageId: selected.id, promo }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Checkout gagal.");
      setCheckout(result as Checkout);
      setStatus("QRIS siap.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Checkout gagal.");
    } finally { setBusy(false); }
  }

  return <>
    <button type="button" className="member-renew-link" onClick={() => void openRenewal()}>Perpanjang</button>
    {open && <div className="renewal-modal-backdrop" role="presentation" onClick={() => !busy && setOpen(false)}><section className="renewal-modal" role="dialog" aria-modal="true" aria-labelledby={`renewal-title-${botId}`} onClick={(event) => event.stopPropagation()}>
      <button type="button" className="renewal-modal-close" aria-label="Tutup" onClick={() => setOpen(false)}>×</button>
      <span className="member-tag">PERPANJANG LANGSUNG</span><h2 id={`renewal-title-${botId}`}>Perpanjang {botName}</h2>
      {!checkout ? <>
        {loadingPlans ? <p>Memuat paket aktif...</p> : <>
          <label>Pilih paket<select value={planId} onChange={(event) => { setPlanId(event.target.value); setQuote(null); setStatus(""); }}><option value="" disabled>Pilih paket</option>{plans.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.duration_days.toLocaleString("id-ID")} hari · {money(item.price)}</option>)}</select></label>
          <label>Kode promo (opsional)<input value={promo} maxLength={40} onChange={(event) => { setPromo(event.target.value.toUpperCase()); setQuote(null); }} placeholder="Masukkan kode promo" /></label>
          <button className="renewal-secondary" type="button" disabled={busy || !selected} onClick={() => void applyPromo()}>{busy ? "Memeriksa..." : "Periksa promo & harga"}</button>
          {selected && <div className="renewal-summary"><span>Tambahan masa aktif</span><strong>{selected.duration_days.toLocaleString("id-ID")} hari</strong><span>Harga paket</span><strong>{money(quote?.subtotal ?? selected.price)}</strong>{Boolean(quote?.discount) && <><span>Diskon promo</span><strong>- {money(quote!.discount)}</strong></>}<span>Total</span><strong>{money(quote?.total ?? selected.price)}</strong></div>}
          <p className="renewal-note">Akun aktif diperpanjang dari tanggal kedaluwarsa. Akun expired mulai dihitung saat pembayaran terkonfirmasi.</p>
          <button className="member-primary" type="button" disabled={busy || loadingPlans || !selected} onClick={() => void submit()}>{busy ? "Memproses..." : "Lanjutkan ke QRIS"}</button>
        </>}
      </> : <><p>Paket {checkout.packageName} · Total QRIS {money(checkout.paymentTotal)}</p><div className="renewal-qr"><Image src={checkout.paymentUrl} alt="QRIS pembayaran perpanjangan bot" width={280} height={280} unoptimized /></div><small>{checkout.paymentTotal !== checkout.amount ? `Total provider ${money(checkout.paymentTotal)} termasuk biaya provider.` : ""}</small></>}
      {status && <p role="status" className="renewal-status">{status}</p>}
    </section></div>}
  </>;
}
