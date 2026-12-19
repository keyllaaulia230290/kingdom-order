"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export default function SiteFooter() {
  const pathname = usePathname();
  const [content, setContent] = useState({ logo: "/optimized/ajra-mark.webp", description: "Solusi kebutuhan Lords Mobile dalam satu tempat: layanan RSS, bot, jual beli akun, dan dukungan pelanggan.", footer: "CEPAT • JELAS • DIDAMPINGI", whatsapp: "6285885385659", instagram: "https://www.instagram.com/ajrastoree/", tiktok: "https://www.tiktok.com/@ajramarketlm" });
  useEffect(() => { fetch("/api/public-settings", { cache: "no-store" }).then(r=>r.json()).then(v=>setContent(old=>({...old,logo:v.site_logo_url==="/ajra-mark.png"?"/optimized/ajra-mark.webp":(v.site_logo_url||old.logo),description:v.site_footer_text||old.description,whatsapp:String(v.support_whatsapp||old.whatsapp).replace(/\D/g,""),instagram:v.site_instagram_url||old.instagram,tiktok:v.site_tiktok_url||old.tiktok}))).catch(()=>{}); }, []);
  if (pathname.startsWith("/calonpengusahasuksessebelum20tahun")) return null;

  return (
      <footer className="ajra-footer">
        <div className="footer-main footer-columns">
          <div className="footer-about">
            <Link className="footer-brand" href="/">
              <Image src={content.logo} alt="Simbol AJRAGAMING" width={48} height={48} unoptimized />
              <span><strong>AJRAGAMING</strong><small>LORDS MOBILE SERVICE</small></span>
            </Link>
            <p>{content.description}</p>
            <div className="footer-socials">
              <a href={content.instagram} target="_blank" rel="noreferrer">INSTAGRAM <b></b></a>
              <a href={content.tiktok} target="_blank" rel="noreferrer">TIKTOK <b></b></a>
            </div>
          </div>
          <div className="footer-column"><h3>NAVIGASI</h3><a href="#layanan">Beranda & Layanan</a><a href="#keunggulan-akun">Keunggulan</a><a href="#owner">Tentang Kami</a><Link href="/order-rss">Order RSS</Link></div>
          <div className="footer-column"><h3>LAYANAN</h3><Link href="/order-rss">RSS Otomatis</Link><Link href="/bot-help/commands">Sewa Bot Help</Link><Link href="/produk/bot-war">Bot War</Link><Link href="/produk/gb-kills-manual">GB Kills</Link><Link href="/produk/full-prison-manual">Full Prison 30 Hero</Link><Link href="/pasang-bot">Bot Bank / Farm</Link><Link href="/account">Jual Beli Akun</Link><Link href="/member-info">Member Platinum</Link></div>
          <div className="footer-column footer-contact"><h3>KONTAK KAMI</h3><p><span>WHATSAPP CUSTOMER SERVICE</span><a href={`https://wa.me/${content.whatsapp}`} target="_blank" rel="noreferrer">+62 858-8538-5659 </a></p><p><span>INSTAGRAM</span><a href={content.instagram} target="_blank" rel="noreferrer">@ajrastoree </a></p><p><span>TIKTOK</span><a href={content.tiktok} target="_blank" rel="noreferrer">@ajramarketlm </a></p></div>
        </div>
        <div className="footer-disclaimer">AjraStore is an independent seller and is not affiliated with, endorsed by, or partnered with IGG (I Got Games).</div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} AJRAGAMING. ALL RIGHTS RESERVED.</span><span>{content.footer}</span></div>
      </footer>
  );
}

