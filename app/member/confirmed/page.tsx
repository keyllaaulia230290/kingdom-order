import Link from "next/link";

export default function EmailConfirmedPage() {
  return <main className="member-auth-shell"><section className="member-auth-card member-auth-result">
    <Link href="/" className="member-back">← AJRAGAMING</Link>
    <div className="member-auth-result-icon">✓</div>
    <p className="member-eyebrow">AJRAGAMING MEMBER CLUB</p>
    <h1>Email Berhasil Dikonfirmasi</h1>
    <p className="member-muted">Email kamu sudah terverifikasi. Akun AJRAGAMING siap digunakan.</p>
    <div className="member-auth-checklist"><span>✓ Email terverifikasi</span><span>✓ Akun berhasil diaktifkan</span><span>✓ Siap mengelola pesanan</span></div>
    <Link className="member-primary member-auth-button" href="/member/login">Login ke Akun →</Link>
    <Link className="member-auth-secondary" href="/">Kembali ke Beranda</Link>
  </section></main>;
}
