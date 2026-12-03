"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const supabase = getSupabaseBrowser();
      if (mode === "register") {
        const settingsResponse = await fetch("/api/public-settings", { cache: "no-store" });
        const settings = await settingsResponse.json();
        if (settings.member_enabled === false || settings.member_registration_enabled === false) {
          throw new Error("Pendaftaran member sedang ditutup. Silakan coba lagi nanti.");
        }
        const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/$/, "");
        const emailRedirectTo = `${siteUrl}/auth/callback?next=${encodeURIComponent("/member/confirmed")}`;
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: name, whatsapp },
            emailRedirectTo,
          },
        });
        if (error) throw error;
        if (!data.session) {
          setMessage("Pendaftaran berhasil. Silakan periksa email dan klik tautan konfirmasi untuk mengaktifkan akun.");
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      router.push("/member");
      router.refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Tidak dapat memproses akun.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="member-auth-shell"><div className="member-auth-card">
    <Link href="/" className="member-back">← AJRASTORE</Link>
    <div className="member-orb">✦</div><p className="member-eyebrow">AJRASTORE MEMBER CLUB</p>
    <h1>{mode === "login" ? "Selamat datang kembali" : "Mulai jadi member"}</h1>
    <p className="member-muted">{mode === "login" ? "Masuk untuk mengelola pesanan dan JraPay." : "Buat akun gratis dan nikmati diskon RSS 10%."}</p>
    <form onSubmit={submit} className="member-form">
      {mode === "register" && <><label>Nama lengkap<input required value={name} onChange={e=>setName(e.target.value)} placeholder="Nama kamu" /></label><label>WhatsApp<input required value={whatsapp} onChange={e=>setWhatsapp(e.target.value)} placeholder="08xxxxxxxxxx" /></label></>}
      <label>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="nama@email.com" /></label>
      <label>Password<input required type="password" minLength={6} value={password} onChange={e=>setPassword(e.target.value)} placeholder="Minimal 6 karakter" /></label>
      {mode === "login" && <div className="member-auth-forgot"><Link href="/member/forgot-password">Lupa password?</Link></div>}
      {message && <div className="member-alert">{message}</div>}
      <button className="member-primary" disabled={busy}>{busy ? "Memproses..." : mode === "login" ? "Masuk ke portal →" : "Daftar gratis →"}</button>
    </form>
    <p className="member-switch">{mode === "login" ? "Belum punya akun? " : "Sudah punya akun? "}<Link href={mode === "login" ? "/member/register" : "/member/login"}>{mode === "login" ? "Daftar sekarang" : "Login"}</Link></p>
    <div className="member-perks"><span>✦ Diskon RSS 10%</span><span>✦ Cashback deposit 10%</span></div>
  </div></main>;
}
