"use client";
import { useEffect, useState, type FormEvent } from "react";
import { usePathname } from "next/navigation";
export default function AdminLayout({children}:{children:React.ReactNode}) {
 const [ready,setReady]=useState(false); const [authenticated,setAuthenticated]=useState(false); const [password,setPassword]=useState(""); const [error,setError]=useState(""); const [busy,setBusy]=useState(false); const path=usePathname();
 useEffect(()=>{let live=true; fetch("/api/admin/session",{cache:"no-store"}).then(r=>r.json()).then(j=>{if(!live)return;setAuthenticated(!!j.authenticated);if(j.authenticated){sessionStorage.setItem("ajra-admin-ready","cookie-session");}}).catch(()=>{}).finally(()=>{if(live)setReady(true)});return()=>{live=false}},[path]);
 async function login(e:FormEvent){e.preventDefault();setBusy(true);setError("");try{const r=await fetch("/api/admin/session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password})});const j=await r.json();if(!r.ok||!j.success)throw new Error(j.error||"Login gagal");sessionStorage.setItem("ajra-admin-ready","cookie-session");setAuthenticated(true);setPassword("");}catch(e){setError(e instanceof Error?e.message:"Login gagal")}finally{setBusy(false)}}
 if(!ready)return <div className="admin-auth-loading">Memeriksa sesi admin...</div>;
 if(!authenticated)return <main className="admin-auth-screen"><form onSubmit={login} className="admin-auth-card"><span>AJRAGAMING ADMIN</span><h1>Masuk ke Dashboard</h1><p>Login satu kali untuk mengakses seluruh fitur administrasi.</p><label>Password Admin<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password" required /></label>{error&&<p role="alert">{error}</p>}<button disabled={busy}>{busy?"MEMERIKSA...":"MASUK"}</button></form></main>;
 return <>{children}</>;
}
