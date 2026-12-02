"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";

export default function SiteHeader() {
  const path = usePathname();
  if (path.startsWith("/order-rss") || path.startsWith("/member") || path.startsWith("/track") || path.startsWith("/qolbiajra") || path.startsWith("/auth") || path.startsWith("/reset-password") || path.startsWith("/calonpengusahasuksessebelum20tahun")) return null;
  return (
    <header className="site-global-header">
      <Link className="site-global-brand" href="/" aria-label="AJRASTORE beranda">
        <Image src="/ajra-mark.png" alt="" width={42} height={42} priority />
        <span><strong>AJRASTORE</strong><small>LORDS MOBILE SERVICE</small></span>
      </Link>
      <nav className="site-global-nav" aria-label="Navigasi utama">
        <Link href="/#layanan">Layanan</Link>
        <Link href="/#owner">Tentang Kami</Link>
        <Link href="/giveaway">Giveaway</Link>
        <Link className="site-global-cta" href="/order-rss">ORDER RSS <span>↗</span></Link>
      </nav>
    </header>
  );
}
