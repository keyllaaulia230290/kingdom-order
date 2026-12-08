"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
export default function CookieConsent() {
  const path = usePathname(); const [visible, setVisible] = useState(false); const [settings, setSettings] = useState(false); const [analytics, setAnalytics] = useState(false);
  useEffect(() => { if (path.startsWith("/calonpengusahasuksessebelum20tahun") || path.startsWith("/qolbiajra")) return; const timer = window.setTimeout(() => { setVisible(localStorage.getItem("ajragaming-cookie-consent") !== "all" && localStorage.getItem("ajragaming-cookie-consent") !== "essential"); }, 0); return () => window.clearTimeout(timer); }, [path]);
  function save(value: "all" | "essential") { localStorage.setItem("ajragaming-cookie-consent", value); localStorage.setItem("ajragaming-cookie-analytics", value === "all" || analytics ? "yes" : "no"); setVisible(false); setSettings(false); }
  if (!visible || path.startsWith("/calonpengusahasuksessebelum20tahun") || path.startsWith("/qolbiajra")) return null;
  return <div className="cookie-consent" role="dialog" aria-modal="true" aria-labelledby="cookie-title"><div className="cookie-consent-card"><h2 id="cookie-title">Pengaturan Cookie</h2><p>AJRAGAMING menggunakan cookie penting untuk menjaga sesi dan fungsi website. Cookie opsional hanya digunakan jika kamu menyetujuinya.</p>{settings && <label className="cookie-toggle"><input type="checkbox" checked={analytics} onChange={e => setAnalytics(e.target.checked)} /> Izinkan cookie analitik opsional</label>}<div className="cookie-actions"><button type="button" onClick={() => save("all")}>Accept All Cookies</button><button type="button" onClick={() => settings ? save("essential") : setSettings(true)}>{settings ? "Simpan pilihan" : "Pengaturan"}</button><button type="button" onClick={() => save("essential")}>Hanya yang penting</button></div></div></div>;
}
