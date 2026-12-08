"use client";
import { useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const supabase = getSupabaseBrowser();
      const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || window.location.origin).replace(/\/$/, "");
      const redirectTo = `${siteUrl}/auth/callback?next=${encodeURIComponent("/reset-password")}`;
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      setSuccess(true);
      setMessage("Jika email terdaftar, tautan untuk mengatur ulang password akan dikirim. Periksa inbox dan folder spam.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Email reset belum dapat dikirim.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="member-auth-shell"><section className="member-auth-card">
    <Link href="/member/login" className="member-back">← Kembali ke Login</Link>
    <div className="member-orb">✉</div><p className="member-eyebrow">AJRAGAMING MEMBER CLUB</p>
    <h1>Lupa Password?</h1>
    <p className="member-muted">Masukkan email akunmu. Kami akan mengirim tautan untuk membuat password baru.</p>
    <form className="member-form" onSubmit={submit}>
      <label>Email<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="nama@email.com" /></label>
      {message && <div className={success ? "member-auth-success" : "member-alert"}>{message}</div>}
      <button className="member-primary" disabled={busy}>{busy ? "Mengirim..." : "Kirim Link Reset →"}</button>
    </form>
    <p className="member-switch"><Link href="/member/login">Kembali ke Login</Link></p>
  </section></main>;
}
