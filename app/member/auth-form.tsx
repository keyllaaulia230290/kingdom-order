"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function requestOtp() {
    setBusy(true); setMessage("");
    try {
      const settingsResponse = await fetch("/api/public-settings", { cache: "no-store" });
      const settings = await settingsResponse.json();
      if (settings.member_enabled === false || (mode === "register" && settings.member_registration_enabled === false)) throw new Error("Layanan member sedang tidak tersedia.");
      const response = await fetch("/api/member/otp/send", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, name: mode === "register" ? name : undefined, email: mode === "register" ? email : undefined, mode }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "Gagal mengirim OTP.");
      setSent(true); setMessage(result.message || "OTP terkirim.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Gagal mengirim OTP."); }
    finally { setBusy(false); }
  }
  async function verify(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/member/otp/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, code, name: mode === "register" ? name : undefined, mode }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error || "OTP tidak dapat diverifikasi.");
      router.push("/member"); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Verifikasi gagal."); }
    finally { setBusy(false); }
  }
  return <main className="member-auth-shell"><div className="member-auth-card">
    <Link href="/" className="member-back">← AJRAGAMING</Link>
    <div className="member-orb">A</div><p className="member-eyebrow">AJRAGAMING MEMBER CLUB</p>
    <h1>{mode === "login" ? "Masuk ke akun" : "Daftar member"}</h1>
    <p className="member-muted">Gunakan nomor WhatsApp. Kami akan mengirim kode verifikasi melalui WhatsApp resmi.</p>
    <form onSubmit={verify} className="member-form">
      {mode === "register" && <><label>Nama lengkap<input required minLength={2} maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="Nama kamu" disabled={sent}/></label><label>Email (opsional)<input type="email" maxLength={160} value={email} onChange={e=>setEmail(e.target.value)} placeholder="nama@email.com" disabled={sent}/></label></>}
      <label>Nomor WhatsApp<input required type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="08xxxxxxxxxx" disabled={sent}/></label>
      {!sent ? <button type="button" className="member-primary" disabled={busy || phone.replace(/\D/g, "").length < 9 || (mode === "register" && name.trim().length < 2)} onClick={()=>void requestOtp()}>{busy ? "Mengirim kode..." : "Kirim kode OTP →"}</button> : <>
        <label>Kode OTP<input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g, "").slice(0,6))} placeholder="6 digit kode" autoComplete="one-time-code"/></label>
        <button className="member-primary" disabled={busy || code.length !== 6}>{busy ? "Memverifikasi..." : "Verifikasi & masuk →"}</button>
        <button type="button" className="member-otp-resend" disabled={busy} onClick={()=>{setSent(false);setCode("");setMessage("");}}>Ganti nomor / kirim ulang</button>
      </>}
      {message && <div className="member-alert">{message}</div>}
    </form>
    <p className="member-switch">{mode === "login" ? "Belum punya akun? " : "Sudah punya akun? "}<Link href={mode === "login" ? "/member/register" : "/member/login"}>{mode === "login" ? "Daftar sekarang" : "Login"}</Link></p>
    <div className="member-perks"><span>Diskon RSS member</span><span>JraPay & riwayat pesanan</span></div>
  </div></main>;
}
