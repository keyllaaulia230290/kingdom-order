import Link from "next/link";
import Image from "next/image";

export default function SiteHeader() {
  return (
    <header className="site-global-header">
      <Link className="site-global-brand" href="/" aria-label="AJRASTORE beranda">
        <Image src="/ajra-mark.png" alt="" width={42} height={42} priority />
        <span><strong>AJRASTORE</strong><small>LORDS MOBILE SERVICE</small></span>
      </Link>
      <nav className="site-global-nav" aria-label="Navigasi utama">
        <Link href="/#layanan">Layanan</Link>
        <Link href="/#owner">Tentang Kami</Link>
        <Link className="site-global-cta" href="https://order.ajra.store">ORDER RSS <span>↗</span></Link>
      </nav>
    </header>
  );
}
