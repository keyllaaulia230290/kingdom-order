"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";

export default function SiteHeader() {
  const path = usePathname();
  const [logo, setLogo] = useState("/ajra-mark.png");
  useEffect(() => { fetch("/api/public-settings", { cache: "no-store" }).then(r=>r.json()).then(v=>{ if(v.site_logo_url) setLogo(v.site_logo_url); if(v.site_favicon_url){let icon=document.querySelector<HTMLLinkElement>('link[rel="icon"]');if(!icon){icon=document.createElement("link");icon.rel="icon";document.head.appendChild(icon);}icon.href=v.site_favicon_url;} }).catch(()=>{}); }, []);
  if (path.startsWith("/order-rss") || path.startsWith("/member") || path.startsWith("/track") || path.startsWith("/qolbiajra") || path.startsWith("/auth") || path.startsWith("/reset-password") || path.startsWith("/calonpengusahasuksessebelum20tahun")) return null;
  return (
    <header className="site-global-header">
      <Link className="site-global-brand" href="/" aria-label="AJRAGAMING beranda">
        <Image src={logo} alt="" width={42} height={42} priority unoptimized />
        <span><strong>AJRAGAMING</strong><small>LORDS MOBILE SERVICE</small></span>
      </Link>
      <nav className="site-global-nav" aria-label="Navigasi utama">
        <Link href="/#layanan">Layanan</Link>
        <Link href="/account">Account</Link>
        <Link href="/#owner">Tentang Kami</Link>
        <Link href="/giveaway">Giveaway</Link>
        <Link className="site-global-cta" href="/order-rss">ORDER RSS <span></span></Link>
      </nav>
    </header>
  );
}
