"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function SiteFooter() {
  const pathname = usePathname();
  if (pathname.startsWith("/calonpengusahasuksessebelum20tahun")) return null;

  return (
      <footer className="ajra-footer">
        <div className="footer-main footer-columns">
          <div className="footer-about">
            <Link className="footer-brand" href="/">
              <Image src="/ajra-mark.png" alt="Simbol AJRASTORE" width={48} height={48} />
              <span><strong>AJRASTORE</strong><small>LORDS MOBILE SERVICE</small></span>
            </Link>
            <p>Solusi kebutuhan Lords Mobile dalam satu tempat: layanan RSS, bot, jual beli akun, dan dukungan pelanggan.</p>
            <div className="footer-socials">
              <a href="https://www.instagram.com/ajrastoree?srtk=MXNpdDcyMGVudmZpcA==" target="_blank" rel="noreferrer">INSTAGRAM <b>↗</b></a>
              <a href="https://www.tiktok.com/@ajramarketlm?_r=1&_t=ZS-9BDea145QRg" target="_blank" rel="noreferrer">TIKTOK <b>↗</b></a>
            </div>
          </div>
          <div className="footer-column"><h3>NAVIGASI</h3><a href="#layanan">Beranda & Layanan</a><a href="#keunggulan-akun">Keunggulan</a><a href="#owner">Tentang Kami</a><a href="https://order.ajra.store">Order RSS</a></div>
          <div className="footer-column"><h3>LAYANAN</h3><a href="https://order.ajra.store">RSS Otomatis</a><a href="#layanan">RSS Manual</a><a href="/pasang-bot">Bot Bank / Farm</a><a href="#keunggulan-akun">Jual Beli Akun</a></div>
          <div className="footer-column footer-contact"><h3>KONTAK KAMI</h3><p><span>WHATSAPP CUSTOMER SERVICE</span><a href="https://wa.me/6285885385659" target="_blank" rel="noreferrer">+62 858-8538-5659 ↗</a></p><p><span>INSTAGRAM</span><a href="https://www.instagram.com/ajrastoree?srtk=MXNpdDcyMGVudmZpcA==" target="_blank" rel="noreferrer">@ajrastoree ↗</a></p><p><span>TIKTOK</span><a href="https://www.tiktok.com/@ajramarketlm?_r=1&_t=ZS-9BDea145QRg" target="_blank" rel="noreferrer">@ajramarketlm ↗</a></p></div>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} AJRASTORE. ALL RIGHTS RESERVED.</span><span>CEPAT • JELAS • DIDAMPINGI</span></div>
      </footer>
  );
}
