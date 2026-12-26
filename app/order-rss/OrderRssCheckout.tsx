"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Check, CheckCircle2, CircleHelp, Loader2, ShieldCheck, X } from "lucide-react";
import styles from "./rss-revamp.module.css";

type ServiceCode = "fast" | "slow";
type Product = { code: string; name: string; description: string; price: number; available: boolean };
type Service = { code: ServiceCode; name: string; description: string; available: boolean; status: "online" | "maintenance" | "offline"; products: Product[] };
type Quote = { subtotal: number; discount: number; memberDiscount: number; promoDiscount: number; tax: number; total: number; promoCode: string | null; isMember: boolean; isPlatinum: boolean };
type Payment = { providerTransactionId: string; amount: number; totalAmount: number; adminFee: number; qrImage: string | null; paymentUrl: string | null; expiresAt: string | null };
type Session = { transactionId: string; orderNumber: string; total: number; payment: Payment };
type PaymentState = "waiting_payment" | "paid" | "expired" | "failed";
type Catalog = { services: Service[]; terms: { title?: string; items?: string[] } };

const storageKey = "ajra-rss-order-session-v2";
const money = (value: number) => `Rp ${Math.round(Number(value) || 0).toLocaleString("id-ID")}`;
const gamePattern = /^\s*\[[^\]]{1,30}\]\s*.+\s+K:(\d{1,4})\s+X:(\d{1,3})\s+Y:(\d{1,4})\s*$/i;

export default function OrderRssCheckout() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [termsService, setTermsService] = useState<ServiceCode | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [serviceCode, setServiceCode] = useState<ServiceCode | null>(null);
  const [productCode, setProductCode] = useState("");
  const [target, setTarget] = useState("");
  const [buyer, setBuyer] = useState({ name: "", whatsapp: "" });
  const [member, setMember] = useState(false);
  const [promo, setPromo] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const [quoteBusy, setQuoteBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [paymentState, setPaymentState] = useState<PaymentState>("waiting_payment");
  const [statusBusy, setStatusBusy] = useState(false);
  const [deliveryStatuses, setDeliveryStatuses] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    void fetch("/api/rss/catalog", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Layanan belum dapat dimuat.");
      if (active) setCatalog(result as Catalog);
    }).catch((error) => { if (active) setLoadError(error instanceof Error ? error.message : "Layanan belum dapat dimuat."); })
      .finally(() => { if (active) setLoading(false); });
    void fetch("/api/member/overview", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) return null;
      return response.json();
    }).then((result) => {
      if (!active || !result) return;
      setMember(true);
      setBuyer({ name: String(result.profile?.display_name || ""), whatsapp: String(result.profile?.whatsapp || "") });
    }).catch(() => {});
    const restoreTimer = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const restored = JSON.parse(saved) as Session;
          if (restored.transactionId && restored.orderNumber && restored.payment) setSession(restored);
        }
      } catch { localStorage.removeItem(storageKey); }
    }, 0);
    return () => { active = false; window.clearTimeout(restoreTimer); };
  }, []);

  useEffect(() => {
    if (session) localStorage.setItem(storageKey, JSON.stringify(session));
    else localStorage.removeItem(storageKey);
  }, [session]);

  const chosenService = useMemo(() => catalog?.services.find((item) => item.code === serviceCode) || null, [catalog, serviceCode]);
  const chosenProduct = useMemo(() => chosenService?.products.find((item) => item.code === productCode) || null, [chosenService, productCode]);
  const targetValid = useMemo(() => {
    const match = gamePattern.exec(target);
    if (!match) return false;
    const kingdom = Number(match[1]);
    return kingdom >= 1 && kingdom <= 1900 && Number(match[2]) <= 511 && Number(match[3]) <= 1023;
  }, [target]);

  async function getQuote() {
    if (!serviceCode || !productCode || !targetValid) {
      setQuoteError("Masukkan Game Information dengan format yang benar terlebih dahulu.");
      return;
    }
    setQuoteBusy(true);
    setQuoteError("");
    try {
      const response = await fetch("/api/rss/quote", { method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store",
        body: JSON.stringify({ serviceCode, productCode, target, promo: promo.trim() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Kode promo atau paket tidak tersedia.");
      setQuote(result as Quote);
    } catch (error) {
      setQuote(null);
      setQuoteError(error instanceof Error ? error.message : "Gagal menghitung total.");
    } finally { setQuoteBusy(false); }
  }

  async function checkout() {
    if (!serviceCode || !productCode || !targetValid || !termsAccepted || !buyer.name.trim() || !buyer.whatsapp.trim()) {
      setNotice("Lengkapi data pesanan dan kontak sebelum melanjutkan.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/rss/orders", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceCode, productCode, target, promo: promo.trim(), termsAccepted: true, buyer }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Checkout gagal.");
      const next: Session = { transactionId: result.transactionId, orderNumber: result.orderNumber, total: Number(result.total), payment: result.payment };
      setSession(next);
      setPaymentState("waiting_payment");
      setDeliveryStatuses([]);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Checkout gagal. Silakan coba kembali."); }
    finally { setBusy(false); }
  }

  useEffect(() => {
    if (!session || paymentState !== "waiting_payment") return;
    let active = true;
    const check = async () => {
      if (!active) return;
      setStatusBusy(true);
      try {
        const response = await fetch(`/api/payment-status?transactionId=${encodeURIComponent(session.transactionId)}`, { cache: "no-store" });
        const result = await response.json();
        if (active && response.ok && result.success) {
          if (["waiting_payment", "paid", "expired", "failed"].includes(result.paymentStatus)) setPaymentState(result.paymentStatus);
          if (Array.isArray(result.deliveryStatuses)) setDeliveryStatuses(result.deliveryStatuses.map(String));
        }
      } finally { if (active) setStatusBusy(false); }
    };
    void check();
    const timer = window.setInterval(() => void check(), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [session, paymentState]);

  function chooseService(code: ServiceCode) {
    setTermsAccepted(false);
    setTermsService(code);
  }
  function agreeToTerms() {
    if (!termsService) return;
    setServiceCode(termsService);
    setProductCode("");
    setTarget("");
    setPromo("");
    setQuote(null);
    setQuoteError("");
    setTermsAccepted(true);
    setTermsService(null);
  }
  function changeProduct(code: string) {
    setProductCode(code);
    setQuote(null);
    setQuoteError("");
  }

  if (session) {
    const statusLine = paymentState === "paid"
      ? deliveryStatuses.includes("manual_review") ? "Pembayaran berhasil. Pesanan sedang ditinjau oleh tim kami."
        : deliveryStatuses.includes("submitted") ? "Supplier mengonfirmasi Order Dispatched. Pemenuhan masih diproses."
          : "Pembayaran berhasil diverifikasi. Pesanan masuk antrean pemrosesan."
      : paymentState === "expired" ? "Waktu pembayaran telah berakhir. Buat pesanan baru untuk membayar kembali."
        : paymentState === "failed" ? "Pembayaran gagal. Hubungi tim bantuan jika dana sudah terpotong."
          : "Menunggu pembayaran terverifikasi.";
    return <main className={styles.shell}><header className={styles.header}><Link className={styles.brand} href="/">AJRAGAMING</Link><span>ORDER RSS</span></header>
      <section className={styles.paymentCard}><div className={styles.paymentIcon}>{paymentState === "paid" ? <CheckCircle2 /> : <ShieldCheck />}</div>
        <p className={styles.eyebrow}>PESANAN {session.orderNumber}</p><h1>{paymentState === "paid" ? "Pembayaran terverifikasi" : paymentState === "waiting_payment" ? "Selesaikan pembayaran" : "Status pembayaran"}</h1>
        <p className={styles.statusText}>{statusLine}</p><strong className={styles.amount}>{money(session.total)}</strong>
        {paymentState === "waiting_payment" && session.payment.qrImage && <div className={styles.qrFrame}><img src={session.payment.qrImage} alt="Kode QRIS pembayaran" /></div>}
        {paymentState === "waiting_payment" && session.payment.paymentUrl && <a className={styles.secondaryButton} href={session.payment.paymentUrl} target="_blank" rel="noreferrer">Buka QRIS</a>}
        <p className={styles.pollText}>{statusBusy && <Loader2 size={14} className={styles.spin} />} Status diperbarui otomatis</p>
        <button className={styles.primaryButton} onClick={() => { setSession(null); setPaymentState("waiting_payment"); setTermsAccepted(false); setServiceCode(null); setProductCode(""); setTarget(""); setQuote(null); }}>
          Pesanan baru
        </button>
      </section></main>;
  }

  return <main className={styles.shell}><header className={styles.header}><Link className={styles.brand} href="/">AJRAGAMING</Link><span>ORDER RSS</span></header>
    <section className={styles.hero}><p className={styles.eyebrow}>LAYANAN LORDS MOBILE</p><h1>Pesan RSS dengan mudah.</h1><p>Pilih layanan, paket, lalu pastikan Game Information sebelum pembayaran.</p></section>
    {loading ? <div className={styles.centerState}><Loader2 className={styles.spin} /> Memuat layanan RSS...</div> : loadError ? <div className={styles.errorBox}><AlertCircle />{loadError}</div> : <>
      {!serviceCode && <section className={styles.serviceGrid} aria-label="Pilih layanan RSS">
        {catalog?.services.map((service) => <article className={`${styles.serviceCard} ${service.code === "fast" ? styles.fast : styles.slow}`} key={service.code}>
          <div className={styles.serviceTop}><span className={styles.servicePill}>{service.code === "fast" ? "PENGIRIMAN CEPAT" : "PILIHAN HEMAT"}<i /></span>
            <span className={`${styles.availability} ${service.available ? styles.online : styles.offline}`}>{service.available ? "Tersedia" : service.status === "maintenance" ? "Maintenance" : "Stok tidak tersedia"}</span></div>
          <h2>{service.name}</h2><p>{service.code === "fast" ? "Pemrosesan lebih cepat untuk kebutuhan RSS kamu." : "Harga lebih ringan dengan proses reguler."}</p>
          <div className={styles.serviceMeta}><span>{service.code === "fast" ? "Harga lebih tinggi" : "Harga lebih murah"}</span><span>{service.products.length} paket</span></div>
          <button className={styles.primaryButton} disabled={!service.available} onClick={() => chooseService(service.code)}>{service.available ? "Pilih layanan" : "Belum tersedia"}</button>
        </article>)}
      </section>}

      {serviceCode && <section className={styles.flow}>
        <button className={styles.backButton} onClick={() => { setServiceCode(null); setProductCode(""); setTarget(""); setQuote(null); }}><ArrowLeft size={16} /> Ubah layanan</button>
        <div className={styles.flowHeading}><div><p className={styles.eyebrow}>LAYANAN DIPILIH</p><h2>{chosenService?.name}</h2></div><span className={styles.selectedPill}><Check size={15} /> Pilihanmu</span></div>
        <section className={styles.panel}><div className={styles.panelHeading}><span className={styles.stepNumber}>1</span><div><h3>Pilih paket RSS</h3><p>Harga dan paket mengikuti layanan yang dipilih.</p></div></div>
          <div className={styles.productGrid}>{chosenService?.products.map((product) => <button key={product.code} className={`${styles.productCard} ${productCode === product.code ? styles.productSelected : ""}`} disabled={!product.available} onClick={() => changeProduct(product.code)}>
            <span className={styles.productCheck}>{productCode === product.code ? <Check size={14} /> : null}</span><strong>{product.name}</strong><small>{product.description || product.code}</small><b>{money(product.price)}</b>{!product.available && <em>Stok sedang tidak tersedia</em>}
          </button>)}</div>
        </section>
        {chosenProduct && <section className={styles.panel}><div className={styles.panelHeading}><span className={styles.stepNumber}>2</span><div><h3>Informasi lokasi pengiriman</h3><p>Gunakan satu baris Game Information dari Lords Mobile.</p></div></div>
          <label className={styles.fieldLabel}>Game Information<input value={target} onChange={(event) => { setTarget(event.target.value); setQuote(null); setQuoteError(""); }} placeholder="Contoh : [Ajr]Ajragaming K:1875 X:165 Y:186" maxLength={240} /></label>
          <p className={styles.warning}><AlertCircle size={17} /> Pastikan seluruh data pengiriman sudah benar. Kesalahan data yang diberikan pembeli bukan tanggung jawab kami dan tidak dapat direfund.</p>
          {target && <p className={targetValid ? styles.validText : styles.errorText}>{targetValid ? "Format lokasi dapat digunakan." : "Gunakan [Guild]Castle K:1875 X:165 Y:186, dengan Kingdom 1–1900."}</p>}
          <div className={styles.buyerGrid}><label className={styles.fieldLabel}>Nama pembeli<input value={buyer.name} onChange={(event) => setBuyer({ ...buyer, name: event.target.value })} placeholder="Nama" maxLength={80} /></label><label className={styles.fieldLabel}>WhatsApp<input value={buyer.whatsapp} onChange={(event) => setBuyer({ ...buyer, whatsapp: event.target.value })} placeholder="08xxxxxxxxxx" inputMode="tel" maxLength={20} /></label></div>
          {member && <p className={styles.memberNote}><CheckCircle2 size={16} /> Akun member terhubung. Benefit member akan dihitung otomatis jika memenuhi syarat.</p>}
        </section>}
        {chosenProduct && targetValid && <section className={styles.panel}><div className={styles.panelHeading}><span className={styles.stepNumber}>3</span><div><h3>Promo dan ringkasan pembayaran</h3><p>QRIS akan dibuat berdasarkan total akhir.</p></div></div>
          <div className={styles.promoRow}><label className={styles.fieldLabel}>Kode promo (opsional)<input value={promo} onChange={(event) => { setPromo(event.target.value.toUpperCase()); setQuote(null); setQuoteError(""); }} placeholder="Masukkan kode promo" maxLength={40} /></label><button className={styles.secondaryButton} disabled={quoteBusy} onClick={getQuote}>{quoteBusy ? <Loader2 className={styles.spin} size={16} /> : null} Hitung total</button></div>
          {quoteError && <p className={styles.errorText}>{quoteError}</p>}
          {quote && <div className={styles.summary}><div><span>Subtotal</span><b>{money(quote.subtotal)}</b></div>{quote.memberDiscount > 0 && <div><span>Diskon member</span><b>− {money(quote.memberDiscount)}</b></div>}{quote.promoDiscount > 0 && <div><span>Diskon promo {quote.promoCode}</span><b>− {money(quote.promoDiscount)}</b></div>}<div><span>Pajak</span><b>{money(quote.tax)}</b></div><div className={styles.totalRow}><span>Total pembayaran</span><b>{money(quote.total)}</b></div></div>}
          <button className={styles.primaryButton} disabled={busy || !quote || !buyer.name.trim() || !buyer.whatsapp.trim()} onClick={checkout}>{busy ? <><Loader2 className={styles.spin} size={17} /> Membuat QRIS...</> : "Lanjutkan pembayaran QRIS"}</button>
          <p className={styles.privacy}><ShieldCheck size={15} /> Pesanan baru diteruskan setelah pembayaran terverifikasi.</p>
        </section>}
      </section>}
    </>}
    {notice && <div className={styles.toast} role="status"><CircleHelp size={18} />{notice}<button aria-label="Tutup pesan" onClick={() => setNotice("")}><X size={16} /></button></div>}
    {termsService && <div className={styles.modalBackdrop} role="presentation" onClick={() => setTermsService(null)}><section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="rss-terms-title" onClick={(event) => event.stopPropagation()}>
      <button className={styles.modalClose} aria-label="Tutup" onClick={() => setTermsService(null)}><X size={20} /></button><div className={styles.modalMark}><AlertCircle /></div>
      <p className={styles.eyebrow}>SYARAT DAN KETENTUAN</p><h2 id="rss-terms-title">{catalog?.terms?.title || "BACA! BACA! BACA! BACA!"}</h2>
      <ul>{(catalog?.terms?.items || ["Pastikan seluruh informasi akun dan lokasi pengiriman sudah benar.", "Periksa nama castle, guild, Kingdom, X, dan Y sebelum melakukan pembayaran.", "Kesalahan informasi pengiriman yang diberikan pembeli merupakan tanggung jawab pembeli.", "Tidak ada refund untuk kesalahan informasi pengiriman yang disebabkan oleh pembeli."]).map((item, index) => <li key={`${index}-${item}`}><span>{index + 1}</span>{item}</li>)}</ul>
      <button className={styles.primaryButton} onClick={agreeToTerms}>SAYA SUDAH MEMBACA DAN MEMAHAMI</button>
    </section></div>}
  </main>;
}
