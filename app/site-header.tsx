"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";

export default function SiteHeader() {
  const path = usePathname();
  const [logo, setLogo] = useState("/optimized/ajra-mark.webp");
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { fetch("/api/public-settings", { cache: "no-store" }).then(r=>r.json()).then(v=>{ if(v.site_logo_url) setLogo(v.site_logo_url === "/ajra-mark.png" ? "/optimized/ajra-mark.webp" : v.site_logo_url); if(v.site_favicon_url){let icon=document.querySelector<HTMLLinkElement>('link[rel="icon"]');if(!icon){icon=document.createElement("link");icon.rel="icon";document.head.appendChild(icon);}icon.href=v.site_favicon_url;} }).catch(()=>{}); }, []);
  if (path.startsWith("/order-rss") || path.startsWith("/member") || path.startsWith("/track") || path.startsWith("/qolbiajra") || path.startsWith("/auth") || path.startsWith("/reset-password") || path.startsWith("/calonpengusahasuksessebelum20tahun")) return null;
  return (
    <header className="site-global-header">
      <Link className="site-global-brand" href="/" aria-label="AJRAGAMING beranda">
        <Image src={logo} alt="" width={42} height={42} priority unoptimized />
        <span><strong>AJRAGAMING</strong><small>LORDS MOBILE SERVICE</small></span>
      </Link>
      <button
        type="button"
        className={`site-global-menu-button${menuOpen ? " is-open" : ""}`}
        aria-label={menuOpen ? "Tutup menu" : "Buka menu"}
        aria-expanded={menuOpen}
        aria-controls="site-global-navigation"
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span></span><span></span><span></span>
      </button>
      <nav id="site-global-navigation" className={`site-global-nav${menuOpen ? " is-open" : ""}`} aria-label="Navigasi utama">
        <Link onClick={() => setMenuOpen(false)} href="/#layanan">Layanan</Link>
        <Link onClick={() => setMenuOpen(false)} href="/account">Account</Link>
        <Link onClick={() => setMenuOpen(false)} href="/#owner">Tentang Kami</Link>
        <Link onClick={() => setMenuOpen(false)} href="/giveaway">Giveaway</Link>
        <Link onClick={() => setMenuOpen(false)} href="/member/login">Masuk Member Portal</Link>
        <Link onClick={() => setMenuOpen(false)} href="/member/register">Daftar Member Portal</Link>
        <Link onClick={() => setMenuOpen(false)} className="site-global-cta" href="/order-rss">ORDER RSS <span></span></Link>
      </nav>
    </header>
  );
}
