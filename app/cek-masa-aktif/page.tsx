"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type BotAccount = {
  id: string;
  nickname: string;
  bot_code: string;
  package: string;
  started_at: string | null;
  expired_at: string | null;
  status: string;
  linked_phone: string | null;
};
type RenewalPackage = { id: string; code: string; name: string; duration_days: number; price: number };
type Quote = { package: RenewalPackage; botCount: number; subtotal: number; discount: number; total: number; promoCode: string | null };
type Payment = { transactionId: string; packageName: string; total: number; paymentTotal: number; paymentUrl: string; expiresAt: string | null };
type PaymentStatus = { payment_status: string; renewal_status: string; package_name: string; duration_days: number; bots: Array<{ bot_name: string; igg_id: string; expiry_after: string | null; renewal_status: string; failure_message: string | null }> };

const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(Number(value) || 0);

export default function CekMasaAktifPage() {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<BotAccount[]>([]);
  const [searchType, setSearchType] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [packages, setPackages] = useState<RenewalPackage[]>([]);
  const [packageId, setPackageId] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [quoteError, setQuoteError] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [payment, setPayment] = useState<Payment | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | null>(null);
  const [paymentError, setPaymentError] = useState("");

  async function searchBots(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!search.trim()) { setErrorMessage("Masukkan IGG ID, nama bot, atau nomor telepon terlebih dahulu."); setSearched(false); setResults([]); return; }
    setLoading(true);
    setSearched(true);
    setCheckedAt(null);
    setResults([]);
    setSelectedIds([]);
    setErrorMessage("");
    setPackages([]);
    setPackageId("");
    setPromoCode("");
    setQuote(null);
    setQuoteError("");
    setPayment(null);
    setPaymentStatus(null);
    try {
      const response = await fetch(`/api/bot-renewal/search?q=${encodeURIComponent(search.trim())}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Pencarian belum berhasil. Coba kembali.");
      const found = Array.isArray(result.results) ? result.results as BotAccount[] : [];
      setCheckedAt(Date.now());
      setResults(found);
      setSearchType(String(result.searchType || ""));
      if (found.length === 1 && result.searchType !== "phone") setSelectedIds([found[0].id]);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Pencarian belum berhasil. Silakan coba beberapa saat lagi.");
    } finally { setLoading(false); }
  }

  function formatDate(value: string | null) {
    if (!value) return "—";
    return new Date(value).toLocaleDateString("id-ID", { day: "2-digit", month: "long", year: "numeric" });
  }

  function daysLeft(value: string | null) {
    if (!value) return 0;
    if (checkedAt === null) return 0;
    return Math.ceil((new Date(value).getTime() - checkedAt) / 86400000);
  }

  function statusFor(bot: BotAccount) {
    const days = daysLeft(bot.expired_at);
    if (bot.status === "suspended") return { text: "SUSPEND", className: "suspended" };
    if (days <= 0) return { text: "EXPIRED", className: "expired" };
    if (days <= 3) return { text: `H-${days}`, className: "warning" };
    return { text: "AKTIF", className: "active" };
  }

  async function loadQuote(nextPackageId: string, botIds = selectedIds, nextPromo = promoCode) {
    if (!nextPackageId || !botIds.length) return;
    setQuoteBusy(true);
    setQuoteError("");
    try {
      const response = await fetch("/api/bot-renewal/quote", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId: nextPackageId, botIds, promoCode: nextPromo }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Gagal menghitung ringkasan pembayaran.");
      setQuote(result as Quote);
    } catch (error) {
      setQuote(null);
      setQuoteError(error instanceof Error ? error.message : "Gagal menghitung ringkasan pembayaran.");
    } finally { setQuoteBusy(false); }
  }

  async function startRenewal() {
    if (!selectedIds.length) return;
    setLoading(true);
    setErrorMessage("");
    try {
      const response = await fetch("/api/bot-renewal", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Paket perpanjangan belum tersedia.");
      const active = Array.isArray(result.packages) ? result.packages as RenewalPackage[] : [];
      if (!active.length) throw new Error("Belum ada paket perpanjangan aktif. Silakan hubungi admin.");
      setPackages(active);
      setPackageId(active[0].id);
      setQuote(null);
      await loadQuote(active[0].id, selectedIds, promoCode);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Gagal memuat paket perpanjangan.");
    } finally { setLoading(false); }
  }

  function toggleBot(id: string) {
    const nextIds = selectedIds.includes(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id];
    setSelectedIds(nextIds);
    setQuote(null);
    if (packageId && nextIds.length) void loadQuote(packageId, nextIds, promoCode);
  }

  async function applyPromo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!packageId) return;
    await loadQuote(packageId, selectedIds, promoCode);
  }

  async function checkout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (checkoutBusy || !quote || !selectedIds.length) return;
    setCheckoutBusy(true);
    setPaymentError("");
    try {
      const response = await fetch("/api/bot-renewal", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packageId, botIds: selectedIds, promoCode, buyerName, buyerPhone }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Gagal membuat transaksi pembayaran.");
      setPayment({ transactionId: result.transactionId, packageName: result.packageName, total: Number(result.total), paymentTotal: Number(result.paymentTotal), paymentUrl: result.paymentUrl, expiresAt: result.expiresAt || null });
      setPaymentStatus(null);
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : "Gagal membuat transaksi pembayaran.");
    } finally { setCheckoutBusy(false); }
  }

  const paymentId = payment?.transactionId;
  useEffect(() => {
    if (!paymentId) return;
    let mounted = true;
    let timer: number | null = null;
    const checkStatus = async () => {
      try {
        const response = await fetch(`/api/bot-renewal?id=${encodeURIComponent(paymentId)}`, { cache: "no-store" });
        const result = await response.json();
        if (mounted && response.ok) {
          setPaymentStatus(result as PaymentStatus);
          if (result.renewal_status === "completed" || ["expired", "failed"].includes(result.payment_status)) {
            if (timer !== null) window.clearInterval(timer);
          }
        }
      } catch { /* The next poll will retry status display; payment callbacks remain server-side. */ }
    };
    void checkStatus();
    timer = window.setInterval(() => { void checkStatus(); }, 4000);
    return () => { mounted = false; if (timer !== null) window.clearInterval(timer); };
  }, [paymentId]);

  function resetSearch() {
    setSearch(""); setResults([]); setSelectedIds([]); setSearched(false); setErrorMessage("");
    setCheckedAt(null);
    setPackages([]); setPackageId(""); setPromoCode(""); setQuote(null); setPayment(null); setPaymentStatus(null);
  }

  return (
    <main className="expiry-page">
      <div className="expiry-backdrop" aria-hidden="true" />
      <div className="expiry-snow-layer" aria-hidden="true">{Array.from({ length: 76 }, (_, i) => <span key={i} className="expiry-snow-particle" style={{ left: `${(i * 29 + 7) % 100}%`, animationDelay: `${(i % 19) * -0.65}s`, animationDuration: `${2.8 + (i % 6) * 0.55}s`, width: `${2 + (i % 4)}px`, height: `${2 + (i % 4)}px` }} />)}</div>
      <div className="expiry-glow expiry-glow-one" aria-hidden="true" /><div className="expiry-glow expiry-glow-two" aria-hidden="true" />
      <div className="expiry-container">
        <header className="expiry-header"><Link href="/" className="expiry-brand" aria-label="AJRAGAMING Beranda"><img src="/ajra-logo.jpeg" alt="" /><span><strong>AJRAGAMING</strong><small>LORDSMOBILE SERVICE</small></span></Link><Link href="/" className="expiry-home">BERANDA</Link></header>
        <section className="expiry-hero"><span className="expiry-eyebrow">AJRAGAMING BOT SERVICE</span><h1>CEK MASA <span>AKTIF</span></h1><p>Periksa masa aktif bot dan perpanjang langsung dengan QRIS.</p><div className="expiry-hero-line"><span /> DATA LAYANAN BOT AJRAGAMING <span /></div></section>
        <section className="expiry-panel">
          <div className="expiry-panel-heading"><div><span className="expiry-kicker">BOT ACCOUNT STATUS</span><h2>Temukan informasi bot kamu</h2><p>Cari berdasarkan IGG ID, nama bot, atau nomor telepon.</p></div><div className="expiry-panel-mark" aria-hidden="true">AJ</div></div>
          <form onSubmit={searchBots} className="expiry-search-form"><label htmlFor="bot-search">IGG ID / NAMA BOT / NOMOR TELEPON</label><div className="expiry-search-row"><input id="bot-search" type="text" placeholder="Contoh: AJRA BOT 01, 123456789, atau 08..." value={search} onChange={(event) => setSearch(event.target.value)} /><button type="submit" disabled={loading}>{loading ? "MENCARI..." : "CEK SEKARANG"}</button></div><small>Nomor telepon akan menampilkan semua bot yang terhubung.</small></form>
          {errorMessage && <div className="expiry-message expiry-message-error" role="alert">{errorMessage}</div>}
          {loading && <div className="expiry-loading"><span className="expiry-loader"/><p>Sedang memproses data bot...</p></div>}
          {searched && !loading && !results.length && !errorMessage && <div className="expiry-message expiry-message-empty"><span className="expiry-message-label">DATA TIDAK DITEMUKAN</span><strong>Bot belum ditemukan</strong><p>Periksa kembali pencarian, lalu coba lagi.</p><button type="button" className="expiry-secondary-button" onClick={resetSearch}>CARI KEMBALI</button></div>}
          {results.length > 0 && !payment && <div className="expiry-results-list"><div className="expiry-results-heading"><div><span className="expiry-kicker">HASIL PENCARIAN {searchType.toUpperCase()}</span><strong>{results.length} bot ditemukan</strong></div>{searchType === "phone" && <small>Pilih satu atau beberapa bot.</small>}</div>
            {results.map((bot) => {
              const status = statusFor(bot);
              const days = daysLeft(bot.expired_at);
              const selected = selectedIds.includes(bot.id);
              return <article key={bot.id} className={`expiry-bot-card ${selected ? "is-selected" : ""}`}>
                <div className="expiry-bot-card-select"><input type="checkbox" aria-label={`Pilih ${bot.nickname} untuk diperpanjang`} checked={selected} onChange={() => toggleBot(bot.id)} /></div>
                <div className="expiry-bot-card-main"><div className="expiry-result-top"><div><span className="expiry-kicker">BOT ACCOUNT</span><h3>{bot.nickname || "Bot"}</h3><p>IGG ID: {bot.bot_code || "-"}</p></div><span className={`expiry-status ${status.className}`}>{status.text}</span></div>
                  <div className="expiry-data-grid"><div><small>PAKET SAAT INI</small><strong>{bot.package || "-"}</strong></div><div><small>TANGGAL EXPIRED</small><strong>{formatDate(bot.expired_at)}</strong></div><div><small>SISA MASA AKTIF</small><strong>{days <= 0 ? "Habis" : `${days} hari`}</strong></div>{bot.linked_phone && <div><small>NOMOR TERTAUT</small><strong>{bot.linked_phone}</strong></div>}</div>
                </div>
              </article>;
            })}
            {!packages.length && <div className="expiry-renew-box"><div><strong>{selectedIds.length ? `${selectedIds.length} bot dipilih` : "Pilih bot untuk melanjutkan"}</strong><p>Harga paket akan ditampilkan sebelum pembayaran.</p></div><button type="button" disabled={!selectedIds.length || loading} onClick={() => void startRenewal()}>{loading ? "MEMUAT..." : searchType !== "phone" && results.length === 1 ? "PERPANJANG SEKARANG" : "LANJUTKAN"}</button></div>}
          </div>}

          {packages.length > 0 && !payment && <section className="expiry-renewal-checkout">
            <div className="expiry-renewal-section-heading"><div><span className="expiry-kicker">LANGKAH 2</span><h3>Pilih paket perpanjangan</h3></div><button type="button" className="expiry-text-button" onClick={() => { setPackages([]); setQuote(null); }}>UBAH PILIHAN BOT</button></div>
            <div className="expiry-package-grid">{packages.map((item) => <button type="button" key={item.id} className={`expiry-package-card ${packageId === item.id ? "is-active" : ""}`} onClick={() => { setPackageId(item.id); setQuote(null); void loadQuote(item.id, selectedIds, promoCode); }}><strong>{item.name}</strong><small>{item.duration_days.toLocaleString("id-ID")} hari</small><b>{money(item.price)} <span>/ bot</span></b></button>)}</div>
            <form onSubmit={applyPromo} className="expiry-promo-form"><label htmlFor="renewal-promo">MASUKKAN KODE PROMO</label><div><input id="renewal-promo" value={promoCode} onChange={(event) => { setPromoCode(event.target.value.toUpperCase()); setQuote(null); }} placeholder="Kode promo"/><button type="submit" disabled={quoteBusy || !packageId}>{quoteBusy ? "MEMERIKSA..." : "TERAPKAN"}</button></div></form>
            {quoteError && <p className="expiry-inline-error" role="alert">{quoteError}</p>}
            {quote && <><div className="expiry-summary"><span className="expiry-kicker">RINGKASAN PERPANJANGAN</span><h3>Bot yang dipilih</h3><ul>{results.filter((bot) => selectedIds.includes(bot.id)).map((bot) => <li key={bot.id}><strong>{bot.nickname}</strong><span>IGG ID: {bot.bot_code}</span></li>)}</ul><div className="expiry-summary-line"><span>Paket</span><strong>{quote.package.name} · {quote.package.duration_days} hari</strong></div><div className="expiry-summary-line"><span>Harga per bot</span><strong>{money(quote.package.price)}</strong></div><div className="expiry-summary-line"><span>Subtotal · {quote.botCount} bot</span><strong>{money(quote.subtotal)}</strong></div><div className="expiry-summary-line"><span>Diskon promo{quote.promoCode ? ` (${quote.promoCode})` : ""}</span><strong>− {money(quote.discount)}</strong></div><div className="expiry-summary-total"><span>Total pembayaran</span><strong>{money(quote.total)}</strong></div></div>
              <form onSubmit={checkout} className="expiry-buyer-form"><span className="expiry-kicker">DATA PEMBELI</span><div><label>Nama pembeli<input required minLength={2} maxLength={100} value={buyerName} onChange={(event) => setBuyerName(event.target.value)} placeholder="Nama" /></label><label>Nomor WhatsApp<input required type="tel" minLength={8} maxLength={24} value={buyerPhone} onChange={(event) => setBuyerPhone(event.target.value)} placeholder="08..." /></label></div>{paymentError && <p className="expiry-inline-error" role="alert">{paymentError}</p>}<button type="submit" className="expiry-pay-button" disabled={checkoutBusy || quoteBusy || !quote}>{checkoutBusy ? "MEMBUAT QRIS..." : "LANJUT PEMBAYARAN"}</button></form></>}
          </section>}

          {payment && <section className="expiry-payment-box"><span className="expiry-kicker">PEMBAYARAN QRIS KIPAY</span><h2>{paymentStatus?.payment_status === "paid" && paymentStatus.renewal_status === "completed" ? "PEMBAYARAN BERHASIL!" : "Selesaikan pembayaran"}</h2>{paymentStatus?.payment_status === "paid" && paymentStatus.renewal_status === "completed" ? <><p>Masa aktif bot berhasil diperpanjang.</p><div className="expiry-payment-results">{paymentStatus.bots.map((bot) => <article key={`${bot.igg_id}-${bot.bot_name}`}><strong>{bot.bot_name}</strong><span>IGG ID: {bot.igg_id}</span><span>Paket: {paymentStatus.package_name} · {paymentStatus.duration_days} hari tambahan</span><span>Masa aktif terbaru: {formatDate(bot.expiry_after)}</span></article>)}</div><button type="button" className="expiry-secondary-button" onClick={resetSearch}>SELESAI</button></> : <><p>Scan QRIS berikut dan bayar sesuai nominal.</p><div className="expiry-payment-amount">{money(payment.paymentTotal)}</div><img className="expiry-qris-image" src={payment.paymentUrl} alt="QRIS pembayaran Kipay"/><div className="expiry-payment-state">Status pembayaran: <strong>{paymentStatus?.payment_status === "paid" ? `LUNAS · ${paymentStatus.renewal_status}` : paymentStatus?.payment_status === "expired" || paymentStatus?.payment_status === "failed" ? paymentStatus.payment_status.toUpperCase() : "MENUNGGU PEMBAYARAN"}</strong></div>{paymentStatus?.renewal_status === "partial_failed" && <div className="expiry-inline-error">Pembayaran sudah diterima, tetapi beberapa bot perlu pemeriksaan. Hubungi admin dan sebutkan transaksi {payment.transactionId}.</div>}<small className="expiry-payment-reference">ID Transaksi: {payment.transactionId}{payment.expiresAt ? ` · QR berlaku sampai ${formatDate(payment.expiresAt)}` : ""}</small></>}</section>}
        </section>
        <section className="expiry-help-strip"><div><span className="expiry-kicker">BUTUH BANTUAN?</span><strong>Tim AJRAGAMING siap membantu.</strong><p>Hubungi customer service jika mengalami kendala saat pengecekan atau pembayaran.</p></div><a href="https://wa.me/6285885385659" target="_blank" rel="noreferrer">HUBUNGI CUSTOMER SERVICE</a></section>
        <footer className="expiry-footer"><Link href="/" className="expiry-footer-brand">AJRAGAMING</Link><span>Solusi kebutuhan Lords Mobile</span><small>© {new Date().getFullYear()} AJRAGAMING. All rights reserved.</small></footer>
      </div>
    </main>
  );
}
