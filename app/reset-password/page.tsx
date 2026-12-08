"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    getSupabaseBrowser().auth.getSession().then(({ data, error }) => {
      if (!active) return;
      setReady(Boolean(data.session) && !error);
      if (error || !data.session) {
        setMessage("Link reset tidak valid atau sudah kedaluwarsa. Silakan minta link reset yang baru.");
      }
    });
    return () => { active = false; };
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    if (password.length < 8) { setMessage("Password minimal 8 karakter."); return; }
    if (password !== confirm) { setMessage("Konfirmasi password belum sama."); return; }
    setBusy(true);
    try {
      const { error } = await getSupabaseBrowser().auth.updateUser({ password });
      if (error) throw error;
      setSaved(true);
      setMessage("Password berhasil diperbarui. Silakan login menggunakan password baru.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Password belum berhasil diperbarui.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="member-auth-shell"><section className="member-auth-card">
    <Link href="/member/login" className="member-back">← AJRAGAMING</Link>
    <div className="member-orb">◆</div><p className="member-eyebrow">AJRAGAMING MEMBER CLUB</p>
    <h1>Atur Ulang Password</h1>
    <p className="member-muted">Buat password baru untuk akun AJRAGAMING kamu.</p>
    {saved ? <><div className="member-auth-success">{message}</div><Link className="member-primary member-auth-button" href="/member/login">Login dengan Password Baru →</Link></> :
      <form className="member-form" onSubmit={submit}>
        <label>Password baru<input required type="password" minLength={8} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Minimal 8 karakter" /></label>
        <label>Konfirmasi password<input required type="password" minLength={8} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="Ulangi password baru" /></label>
        <p className="member-auth-hint">Gunakan minimal 8 karakter. Pastikan kedua kolom password sama.</p>
        {message && <div className="member-alert">{message}</div>}
        <button className="member-primary" disabled={busy || !ready}>{busy ? "Menyimpan..." : !ready ? "Menunggu link reset..." : "Simpan Password →"}</button>
      </form>}
    <p className="member-switch"><Link href="/member/login">Kembali ke Login</Link></p>
  </section></main>;
}
