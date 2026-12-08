'use client';

import { FormEvent, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LockKeyhole, LoaderCircle } from 'lucide-react';
import { getSupabaseBrowser } from '@/lib/supabase-browser';

export default function QolbiAjraLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      const supabase = getSupabaseBrowser();
      const { data, error: loginError } = await supabase.auth.signInWithPassword({ email, password });
      if (loginError || !data.user) throw new Error('Email atau password tidak sesuai.');
      const response = await fetch('/api/qolbiajra/data?section=overview', { cache: 'no-store' });
      if (response.status === 403) {
        await supabase.auth.signOut();
        throw new Error('Akun ini tidak memiliki izin pengelola.');
      }
      router.replace('/qolbiajra');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login gagal. Coba lagi.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 px-5 py-12 text-white flex items-center justify-center">
      <div className="w-full max-w-md rounded-3xl border border-cyan-900/60 bg-slate-900 p-8 shadow-2xl shadow-cyan-950/30">
        <div className="mb-7 flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-400/10 text-cyan-300"><LockKeyhole size={28}/></div>
        <p className="text-sm font-semibold tracking-[.25em] text-cyan-300">AJRAGAMING</p>
        <h1 className="mt-2 text-3xl font-bold">Pengelola Login</h1>
        <p className="mt-2 text-sm text-slate-400">Masuk untuk membuka panel pengelola.</p>
        <form onSubmit={handleSubmit} className="mt-8 space-y-4">
          <label className="block text-sm text-slate-300">Email<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-400" /></label>
          <label className="block text-sm text-slate-300">Password<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 outline-none focus:border-cyan-400" /></label>
          {error && <p role="alert" className="rounded-xl border border-red-900 bg-red-950/50 p-3 text-sm text-red-300">{error}</p>}
          <button disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-3 font-bold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-60">{loading && <LoaderCircle className="animate-spin" size={18}/>}Masuk</button>
        </form>
        <p className="mt-6 text-xs text-slate-500">Akses dibatasi untuk email yang tercantum pada ADMIN_EMAIL.</p>
      </div>
    </main>
  );
}
