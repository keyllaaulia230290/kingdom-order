"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, ListChecks, Gift, Pickaxe, Swords, Truck, Crown, Hammer, FlaskConical, HeartPulse, Users, Ban, CheckCircle2, Sparkles, CalendarDays, CalendarRange, Infinity as InfinityIcon, Clock3, Gem, TicketPercent, BadgeCheck } from "lucide-react";

const miningOptions = ["Food", "Stone", "Wood", "Ore", "Gold"];

export default function PasangBot() {
  const router = useRouter();
  const [mining, setMining] = useState<string[]>([]);
  const [selectedPackage, setSelectedPackage] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [promoStatus, setPromoStatus] = useState<{ok:boolean; message:string; discount:number; total:number; subtotal:number} | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);

  const [form, setForm] = useState({
    nickname: "",
    adminNick: "",
    mode: "Klan",
    relogin: "",
    slot: "",
    darknestLevel: "",
    darknestMode: "1 Troop",
    train: "",
    heal: "ON",
    research: "",
    building: "",
    monster: "",
    botCode: "",
    familiar: "",
    heroStage: "Normal",
    shield: "Auto Shield",
    loginVia: "Gmail",
    email: "",
    password: "",
  });

  function updateField(field: string, value: string) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function toggleMining(value: string) {
    setMining((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );
  }

  const packagePrices: Record<string, number> = { "1 Bulan": 25000, "3 Bulan": 75000, "6 Bulan": 135000, "1 Tahun": 200000, Permanent: 400000 };
  const selectedPrice = packagePrices[selectedPackage] || 0;
  const money = (value: number) => new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(value);

  async function applyPromo() {
    if (!selectedPackage) { setPromoStatus({ok:false,message:"Pilih paket terlebih dahulu.",discount:0,total:0,subtotal:0}); return; }
    if (!promoCode.trim()) { setPromoStatus({ok:false,message:"Masukkan kode promo terlebih dahulu.",discount:0,total:selectedPrice,subtotal:selectedPrice}); return; }
    setPromoBusy(true); setPromoStatus(null);
    try {
      const response = await fetch("/api/bot/quote", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ packageName:selectedPackage, promo:promoCode.trim() }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Kode promo tidak dapat digunakan.");
      setPromoStatus({ok:true,message:`Kode ${result.promoCode} berhasil digunakan.`,discount:result.discount,total:result.total,subtotal:result.subtotal});
    } catch (error) {
      setPromoStatus({ok:false,message:error instanceof Error ? error.message : "Gagal memeriksa promo.",discount:0,total:selectedPrice,subtotal:selectedPrice});
    } finally { setPromoBusy(false); }
  }

  function handleContinue() {
    if (!selectedPackage) return;
    const { password, ...safeForm } = form;
    sessionStorage.setItem("ajra_bot_data", JSON.stringify({ ...safeForm, mining, selectedPackage, promoCode: promoStatus?.ok ? promoCode.trim().toUpperCase() : "" }));
    router.push("/pembayaran");
  }

  return (
    <main className="bot-page">
      <div className="bot-page-backdrop" aria-hidden="true" />

      <div className="bot-bg-glow glow-one" />
      <div className="bot-bg-glow glow-two" />

      <div className="bot-container">
        {/* HEADER */}

        <header className="bot-header">
          <div className="bot-brand">
            <span>AJRAGAMING</span>
            <small>LORDSMOBILE BOT SERVICE</small>
          </div>

          <Link href="/"  className="back-button">
            ← HOME
          </Link>
        </header>

        {/* HERO */}

        <section className="bot-hero">
          <span className="bot-eyebrow">AJRAGAMING • BOT SERVICE</span>

          <h1>
            Pasang <span>Bot</span>
          </h1>

          <p>
            Atur konfigurasi bot sesuai kebutuhan akun Lords Mobile kamu.
          </p>
        </section>

        {/* FITUR */}

        <section className="bot-section">
          <div className="section-heading">
            <span>01</span>

            <div>
              <h2>Fitur Bot</h2>
              <p>Fitur yang tersedia pada layanan bot.</p>
            </div>
          </div>

          <div className="feature-grid">
            {[
              [ShieldCheck, "Auto Shield & Anti"], [ListChecks, "Auto Daily Quest"], [Gift, "Send Help & Collect Gifts"], [Truck, "Auto Supply RSS"], [Pickaxe, "Nambang & Realm"], [Swords, "Join Rally Darknest"], [Truck, "Auto Cargo"], [Crown, "Hero Stage"], [Sparkles, "Auto Colosseum"], [Hammer, "Auto Build"], [FlaskConical, "Auto Research"], [HeartPulse, "Auto Heal"], [Swords, "Auto Train"], [ShieldCheck, "Attack Monster"], [Sparkles, "Auto Familiar"], [Users, "Guild Bank"], [Ban, "Blacklist"], [CheckCircle2, "Whitelist"], [Sparkles, "Dan Lain-lain"],
            ].map(([Icon, title]) => {
              const FeatureIcon = Icon as typeof ShieldCheck;
              return <div className="feature-card" key={String(title)}>
                <span className="feature-emoji" aria-hidden="true"><FeatureIcon size={22} strokeWidth={2.2} /></span>
                <strong>{String(title)}</strong>
              </div>;
            })}
          </div>
        </section>

        {/* FORM */}

        <section className="bot-section">
          <div className="section-heading">
            <span>02</span>

            <div>
              <h2>Pengaturan Bot</h2>
              <p>Isi konfigurasi bot akun kamu.</p>
            </div>
          </div>

          <div className="form-card">
            <div className="form-grid">
              <Field
                label="Nickname Akun"
                value={form.nickname}
                onChange={(value) => updateField("nickname", value)}
                placeholder="Nickname bot"
              />

              <Field
                label="Nick Admin"
                value={form.adminNick}
                onChange={(value) => updateField("adminNick", value)}
                placeholder="Nick yang bisa memerintah"
              />

              <Select
                label="Mode Bot"
                value={form.mode}
                onChange={(value) => updateField("mode", value)}
                options={["Klan", "Pribadi"]}
              />

              <Field
                label="Waktu Relogin"
                value={form.relogin}
                onChange={(value) => updateField("relogin", value)}
                placeholder="Contoh: 5 menit"
              />

              {/* MINING */}

              <div className="field full">
                <label>Tipe Nambang</label>

                <div className="checkbox-grid">
                  {miningOptions.map((item) => (
                    <label className="check-card" key={item}>
                      <input
                        type="checkbox"
                        checked={mining.includes(item)}
                        onChange={() => toggleMining(item)}
                      />

                      <span>{item}</span>
                    </label>
                  ))}
                </div>
              </div>

              <Field
                label="Jumlah Slot Nambang"
                value={form.slot}
                onChange={(value) => updateField("slot", value)}
                placeholder="Contoh: 5"
              />

              <Field
                label="Join Darknest Level"
                value={form.darknestLevel}
                onChange={(value) => updateField("darknestLevel", value)}
                placeholder="Contoh: 1-6"
              />

              <Select
                label="Darknest"
                value={form.darknestMode}
                onChange={(value) => updateField("darknestMode", value)}
                options={["1 Troop", "Full"]}
              />

              <Field
                label="Latih Pasukan"
                value={form.train}
                onChange={(value) => updateField("train", value)}
                placeholder="Contoh: T4"
              />

              <Select
                label="Auto Heal"
                value={form.heal}
                onChange={(value) => updateField("heal", value)}
                options={["ON", "OFF"]}
              />

              <Field
                label="Riset yang Diutamakan"
                value={form.research}
                onChange={(value) => updateField("research", value)}
                placeholder="Contoh: Militer"
              />

              <Field
                label="Upgrade Bangunan"
                value={form.building}
                onChange={(value) => updateField("building", value)}
                placeholder="Contoh: Manor"
              />

              <Field
                label="Kill Monster Level"
                value={form.monster}
                onChange={(value) => updateField("monster", value)}
                placeholder="Contoh: 1-2"
              />

              <Field
                label="Kode Bot"
                value={form.botCode}
                onChange={(value) => updateField("botCode", value)}
                placeholder="Contoh: 1"
              />

              <Field
                label="Familiar Pact"
                value={form.familiar}
                onChange={(value) => updateField("familiar", value)}
                placeholder="Contoh: 1-4"
              />

              <Select
                label="Stage Hero"
                value={form.heroStage}
                onChange={(value) => updateField("heroStage", value)}
                options={["Normal", "Elite"]}
              />

              <Select
                label="Auto Shield"
                value={form.shield}
                onChange={(value) => updateField("shield", value)}
                options={[
                  "Auto Shield",
                  "Shield kalau diintai",
                  "Shield kalau di rally",
                  "Shield kalau di attack",
                ]}
              />
            </div>
          </div>
        </section>

        {/* LOGIN */}

        <section className="bot-section">
          <div className="section-heading">
            <span>03</span>

            <div>
              <h2>Data Login Akun</h2>
              <p>Data login digunakan untuk proses pemasangan bot.</p>
            </div>
          </div>

          <div className="form-card">
            <div className="form-grid">
              <Select
                label="Login Via"
                value={form.loginVia}
                onChange={(value) => updateField("loginVia", value)}
                options={["Gmail", "IGG Account", "Facebook"]}
              />

              <Field
                label="Email / Account"
                value={form.email}
                onChange={(value) => updateField("email", value)}
                placeholder="Masukkan email / account"
              />

              <div className="field">
                <label>Password</label>

                <input
                  type="password"
                  value={form.password}
                  onChange={(e) => updateField("password", e.target.value)}
                  placeholder="••••••••"
                  autoComplete="off"
                />
              </div>
            </div>
          </div>
        </section>

        {/* NOTE */}

        <section className="notice-card">
          <div className="notice-icon">!</div>

          <div>
            <h3>Keterangan Tambahan</h3>

            <ul>
              <li><strong>Otomatis:</strong> Selain pengaturan di atas akan dijalankan otomatis oleh sistem.</li>

              <li><strong>Top up:</strong> Akun wajib sudah melakukan top up minimal paket pemula Rp3.000.</li>

              <li><strong>Bank Klan:</strong> Minimal Castle Lv 20 untuk akses Bank Klan.</li>

              <li><strong>Upgrade Castle:</strong> Jika masih di bawah Lv 20, fokus utama upgrade Castle terlebih dahulu.</li>
            </ul>
          </div>
        </section>

<section className="package-section">
  <div className="section-heading">
    <span>04</span>

    <div>
      <h2>Pilihan Paket</h2>
      <p>Pilih masa aktif bot sesuai kebutuhan kamu.</p>
    </div>
  </div>

  <div className="package-grid">
    {[
      {
        name: "1 Bulan",
        price: "Rp25.000",
        desc: "Cocok untuk mencoba layanan",
      },
      {
        name: "3 Bulan",
        price: "Rp75.000",
        desc: "Pilihan paling fleksibel",
      },
      {
        name: "6 Bulan",
        price: "Rp135.000",
        desc: "Untuk penggunaan jangka panjang",
      },
      {
        name: "1 Tahun",
        price: "Rp200.000",
        desc: "Lebih praktis untuk setahun",
      },
      {
        name: "Permanent",
        price: "Rp400.000",
        desc: "Sekali bayar, tanpa batas masa aktif",
        featured: true,
      },
    ].map((pkg) => {
      const active = selectedPackage === pkg.name;

      return (
        <button
          type="button"
          key={pkg.name}
          className={`package-card ${active ? "active" : ""} ${
            pkg.featured ? "featured" : ""
          }`}
          onClick={() => setSelectedPackage(pkg.name)}
        >
          {pkg.featured && (
            <span className="package-badge">BEST VALUE</span>
          )}

          <span className="package-icon" aria-hidden="true">{pkg.name === "1 Bulan" ? <CalendarDays size={25}/> : pkg.name === "3 Bulan" ? <CalendarRange size={25}/> : pkg.name === "6 Bulan" ? <Clock3 size={25}/> : pkg.name === "1 Tahun" ? <Gem size={25}/> : <InfinityIcon size={27}/>}</span>

          <strong className="package-name">{pkg.name}</strong>

          <span className="package-price">{pkg.price}</span>

          <small>{pkg.desc}</small>

          <span className="package-check">
            {active ? " DIPILIH" : "PILIH PAKET"}
          </span>
        </button>
      );
    })}
  </div>
  <div className="bot-promo-panel">
    <div className="bot-promo-title"><TicketPercent size={20}/><div><strong>Punya Kode Promo?</strong><small>Masukkan kode untuk melihat potongan harga.</small></div></div>
    <div className="bot-promo-input"><input aria-label="Kode promo" value={promoCode} onChange={(e)=>{setPromoCode(e.target.value.toUpperCase());setPromoStatus(null);}} placeholder="Masukkan kode promo" maxLength={40}/><button type="button" onClick={applyPromo} disabled={promoBusy || !selectedPackage}>{promoBusy ? "MEMERIKSA..." : "GUNAKAN"}</button></div>
    {promoStatus && <p className={promoStatus.ok ? "bot-promo-feedback success" : "bot-promo-feedback error"}>{promoStatus.ok ? <BadgeCheck size={16}/> : <ShieldCheck size={16}/>} {promoStatus.message}</p>}
    {selectedPackage && <div className="bot-payment-summary"><div><span>Harga paket</span><strong>{money(selectedPrice)}</strong></div><div><span>Diskon promo</span><strong>−{money(promoStatus?.ok ? promoStatus.discount : 0)}</strong></div><div className="bot-payment-total"><span>Total pembayaran</span><strong>{money(promoStatus?.ok ? promoStatus.total : selectedPrice)}</strong></div></div>}
  </div>
<button
  type="button"
  className="continue-button"
  onClick={handleContinue}
  disabled={!selectedPackage}
>
  LANJUTKAN KE PEMBAYARAN →
</button>
</section>
      </div>
    </main>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="field">
      <label>{label}</label>

      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
}) {
  return (
    <div className="field">
      <label>{label}</label>

      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((option) => (
          <option value={option} key={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}
