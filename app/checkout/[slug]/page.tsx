"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { botHelpPackages, catalogProducts, parseTargetLine, rssManualPackages } from "@/lib/catalog";

type Target = { raw: string; packageCode: string };
const money = (n: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n);
const rules = ["Masuk ke klan terbuka — tanpa lamaran dan tanpa batas minimal Might.", "Dilarang mengganti nama.", "Cari lokasi yang bersih dan pastikan tidak ada objek di sekitar.", "Bot RSS dilarang dijadikan R5 sebelum proses pengiriman selesai.", "Jika RSS kurang, jangan keluar klan atau pindah lokasi. Screenshot kondisi RSS dan kirim ke admin.", "Disarankan membuat klan sendiri untuk meminimalkan risiko klan dibubarkan saat proses pengiriman.", "Jika meninggalkan klan, mengganti nama, atau klan dibubarkan, pesanan RSS dianggap telah selesai."];
export default function CheckoutPage() {
  const params = useParams<{ slug: string }>();
  const product = catalogProducts.find((p) => p.slug === params.slug);
  const [targets, setTargets] = useState<Target[]>([{ raw: "", packageCode: "44444" }]);
  const [packageCode, setPackageCode] = useState("auto-help-only");
  const [target, setTarget] = useState("");
  const [heads, setHeads] = useState(1);
  const [kills, setKills] = useState(300);
  const [kingdom, setKingdom] = useState("");
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("62");
  const [email, setEmail] = useState("");
  const [promo, setPromo] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [showRssRules, setShowRssRules] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [clanScreenshot, setClanScreenshot] = useState<File | null>(null);
  const [payment, setPayment] = useState<{ transactionId: string; qrImage?: string; checkoutUrl?: string } | null>(null);
  const targetData = useMemo(() => parseTargetLine(target), [target]);
  const rssTargetData = useMemo(() => targets.map((item) => parseTargetLine(item.raw)), [targets]);
  if (!product || !product.checkoutType) return <main className="commerce-page"><div className="commerce-shell"><h1>Checkout tidak tersedia</h1><Link href="/">Kembali</Link></div></main>;
  const selectedProduct = product;
  const checkoutType = selectedProduct.checkoutType;
  let amount = 0;
  if (checkoutType === "rss-manual") amount = targets.reduce((sum, item) => sum + (rssManualPackages.find((p) => p.code === item.packageCode)?.price || 0), 0);
  if (checkoutType === "bot-help") amount = botHelpPackages.find((p) => p.code === packageCode)?.price || 0;
  if (checkoutType === "prison-manual") amount = heads * 1000;
  if (checkoutType === "kills-manual") amount = Math.floor(kills / 100) * 5000;
  const valid = name.trim().length >= 2 && /^62\d{8,13}$/.test(whatsapp) && accepted && (checkoutType !== "rss-manual" || (targets.length > 0 && rssTargetData.every((item) => !!item && item.kingdom >= 1 && item.kingdom <= 1990))) && (checkoutType !== "bot-help" || (Number(kingdom) >= 1 && (packageCode !== "full-features" || Number(kingdom) <= 1950) && !!target.trim() && !!clanScreenshot)) && (checkoutType !== "prison-manual" || (!!parseTargetLine(target) && parseTargetLine(target)!.kingdom <= 1950 && heads >= 1 && heads <= 30)) && (checkoutType !== "kills-manual" || (!!parseTargetLine(target) && parseTargetLine(target)!.kingdom <= 2017 && kills >= 300 && kills % 100 === 0));
  async function submit() {
    if (!valid) { setNotice("Periksa kembali data, persetujuan, dan batas layanan."); return; }
    setBusy(true); setNotice("");
    try {
      let screenshotPath: string | null = null;
      if (checkoutType === "bot-help") {
        if (!clanScreenshot) throw new Error("Screenshot klan wajib diunggah.");
        const uploadData = new FormData(); uploadData.set("file", clanScreenshot);
        const uploadResponse = await fetch("/api/manual-orders/upload", { method: "POST", body: uploadData });
        const uploadResult = await uploadResponse.json();
        if (!uploadResponse.ok || !uploadResult.success) throw new Error(uploadResult.error || "Upload screenshot gagal.");
        screenshotPath = uploadResult.storagePath;
      }
      const response = await fetch("/api/manual-orders/create-qris", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ productSlug: selectedProduct.slug, customer: { name, whatsapp, email }, promoCode: promo, details: { target, targets, packageCode, heads, kills, kingdom, screenshotPath } }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || "Gagal membuat tagihan.");
      setPayment(result.data); setNotice("QRIS berhasil dibuat. Selesaikan pembayaran, lalu periksa status transaksi.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Terjadi kesalahan."); }
    finally { setBusy(false); }
  }
  async function checkPayment() {
    if (!payment) return;
    setBusy(true);
    try { const response = await fetch("/api/manual-orders/check-qris", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ transactionId: payment.transactionId }) }); const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.error || "Status belum dapat diperiksa."); setNotice(result.data.status === "paid" ? "Pembayaran berhasil diverifikasi. Pesanan sudah masuk antrean AJRASTORE." : `Status pembayaran: ${result.data.status}`); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Gagal memeriksa pembayaran."); }
    finally { setBusy(false); }
  }
  return <main className="commerce-page"><div className="commerce-shell">{checkoutType === "rss-manual" && showRssRules && <div className="commerce-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="rss-rules-title"><section className="commerce-modal"><span className="commerce-kicker">AJRASTORE · RSS MANUAL</span><h2 id="rss-rules-title">KETENTUAN PENGIRIMAN RSS</h2><ol>{rules.map((rule) => <li key={rule}>{rule}</li>)}</ol><p>Jam operasional 05.30–22.00 WIB. Maksimal Kingdom 1990. Pastikan seluruh data target sudah benar sebelum membayar.</p><button type="button" className="commerce-primary" onClick={() => setShowRssRules(false)}>SAYA MENGERTI</button></section></div>}<Link href={`/produk/${selectedProduct.slug}`} className="commerce-back">← KEMBALI KE PRODUK</Link><header className="commerce-heading"><span className="commerce-kicker">AJRASTORE ORDER STUDIO</span><h1>{selectedProduct.name}</h1><p>Pengalaman pemesanan yang lebih nyaman, aman, dan praktis.</p><div className="checkout-trust-row"><span>DATA TERVALIDASI</span><span>PEMBAYARAN QRIS</span><span>BANTUAN AJRASTORE</span></div></header>
    {checkoutType === "rss-manual" && <section className="commerce-panel"><h2>Ketentuan Pengiriman RSS</h2><ol>{rules.map((r) => <li key={r}>{r}</li>)}</ol><p>Jam operasional 05.30–22.00 WIB. Maksimal Kingdom 1990.</p><h3>Lokasi dan paket RSS</h3>{targets.map((item,index) => { const parsed = rssTargetData[index]; return <div className="rss-target-card" key={index}><label>Target lokasi {index + 1}</label><textarea value={item.raw} onChange={(e) => setTargets((current) => current.map((row,i) => i===index?{...row,raw:e.target.value}:row))} placeholder="[Tir]Seribuuu K:1635 X:715 Y:61" />{parsed && <div className="parsed-target">Guild: {parsed.guild || "-"} · Nickname: {parsed.nickname} · K: {parsed.kingdom} · X: {parsed.x} · Y: {parsed.y}</div>}<label>Pilih paket RSS</label><div className="rss-package-grid">{rssManualPackages.map((p)=><button type="button" key={p.code} className={`rss-package-option ${item.packageCode===p.code?"is-selected":""}`} aria-pressed={item.packageCode===p.code} onClick={()=>setTargets((current)=>current.map((row,i)=>i===index?{...row,packageCode:p.code}:row))}><span>{p.code}</span><small>{p.resources}</small><strong>{money(p.price)}</strong></button>)}</div>{targets.length>1&&<button type="button" className="remove-target" onClick={()=>setTargets((current)=>current.filter((_,i)=>i!==index))}>HAPUS LOKASI</button>}</div>})}<button type="button" className="add-target" disabled={targets.length>=20} onClick={()=>setTargets((current)=>current.length>=20?current:[...current,{raw:"",packageCode:"44444"}])}>TAMBAH LOKASI LAIN ({targets.length}/20)</button></section>}
    {checkoutType === "bot-help" && <section className="commerce-panel"><h2>Pilih Paket Bot Help</h2>{botHelpPackages.map((p) => <label className="commerce-choice" key={p.code}><input type="radio" checked={packageCode === p.code} onChange={() => setPackageCode(p.code)} /><span>{p.name}<small>{p.details}</small></span><b>{money(p.price)}/bulan</b></label>)}<p>Fitur Full Features: Auto Help, Auto Buildspam, Auto Kill Monster, Auto GF, RSS bot, dan pelacakan Monster/Ladang/Darkness.</p><label>Kingdom</label><input value={kingdom} onChange={(e) => setKingdom(e.target.value)} inputMode="numeric" placeholder="Contoh 1635" /><label>Nama Guild</label><input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Masukkan nama guild" /><label>Screenshot klan</label><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setClanScreenshot(e.target.files?.[0] || null)} /><small>JPG, PNG, atau WEBP maksimal 5 MB.</small></section>}
    {checkoutType === "prison-manual" && <section className="commerce-panel"><h2>Attack Manual</h2><p>Jasa Full In Penjara sesuai target pelanggan agar Altar tetap aktif. Maksimal Kingdom 1950.</p><label>Target lokasi</label><input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="[Tir]Chive K:716 X:615 Y:518" /><label>Jumlah kepala (1–30)</label><input type="number" min="1" max="30" value={heads} onChange={(e) => setHeads(Math.max(1, Math.min(30, Number(e.target.value))))} /></section>}
    {checkoutType === "kills-manual" && <section className="commerce-panel"><h2>Attack Sendiri</h2><p>Kerajaan tersedia 1–2017. Proses maksimal 3 hari. Nominal minimal 300M dan kelipatan 100M.</p><ol><li>Tim AJRASTORE mendatangi kerajaan yang ditentukan pelanggan.</li><li>Jika pihak lain menyerang selama proses, AJRASTORE tidak bertanggung jawab.</li><li>Setelah maksimal 3 hari, bot Auto Heal dinonaktifkan.</li></ol><label>Target lokasi</label><input value={target} onChange={(e) => setTarget(e.target.value)} placeholder="[Val]Irtup K:1637 X:165 Y:715" /><label>Nominal kills (M)</label><input type="number" min="300" step="100" value={kills} onChange={(e) => setKills(Number(e.target.value))} /></section>}
    <section className="commerce-panel customer-panel"><div className="panel-heading-row"><span className="panel-icon">✦</span><div><span className="commerce-kicker">DETAIL PEMESANAN</span><h2>Data Pelanggan</h2><p>Informasi ini digunakan untuk konfirmasi dan pembaruan pesanan.</p></div></div><label>Nama</label><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama pelanggan" /><label>Email (opsional)</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nama@email.com" /><label>WhatsApp (awali 62)</label><input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value.replace(/\D/g, ""))} inputMode="numeric" placeholder="628xxxxxxxxxx" /><label>Kode promo (opsional)</label><input value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} placeholder="Kode promo" /><label className="commerce-consent"><input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} /> Saya memastikan data pesanan benar dan menyetujui ketentuan layanan.</label><div className="commerce-total"><div><span>RINGKASAN PEMBAYARAN</span><small>Total tagihan</small></div><strong>{money(amount)}</strong></div><button className="commerce-primary" disabled={busy || !!payment} onClick={submit}>{busy ? "MEMPROSES..." : "BUAT PEMBAYARAN QRIS"}</button>{payment && <div className="commerce-payment"><p>Transaction ID: {payment.transactionId}</p>{payment.qrImage && <img src={payment.qrImage} alt="QRIS pembayaran" />}{payment.checkoutUrl && <a href={payment.checkoutUrl} target="_blank" rel="noreferrer">BUKA HALAMAN PEMBAYARAN</a>}<button onClick={checkPayment} disabled={busy}>PERIKSA STATUS PEMBAYARAN</button></div>}{notice && <p className="commerce-notice" role="status">{notice}</p>}</section>
  </div></main>;
}
