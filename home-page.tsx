"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { catalogProducts } from "@/lib/catalog";
import { supabase } from "@/lib/supabase";



export default function Home() {
  const [chatText, setChatText] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [banners, setBanners] = useState<{ id: string; title: string; image_url: string; target_url: string | null }[]>([]);
  const [bannerIndex, setBannerIndex] = useState(0);
  const [promotion, setPromotion] = useState<{ image_url: string; target_url: string | null; title: string } | null>(null);
  const [showPromotion, setShowPromotion] = useState(false);
  const [products, setProducts] = useState(catalogProducts);

  useEffect(() => {
    let active = true;
    async function loadHomepageContent() {
      const [bannerResult, promoResult, productResult] = await Promise.all([
        supabase.from("site_banners").select("id,title,image_url,target_url").eq("is_active", true).order("sort_order", { ascending: true }),
        supabase.from("site_promotions").select("title,image_url,target_url").eq("is_active", true).eq("show_on_first_visit", true).limit(1).maybeSingle(),
        supabase.from("product_catalog").select("slug,name,category,description,image_url,price_label,is_active,is_coming_soon,sort_order,checkout_type").eq("is_active", true).order("sort_order", { ascending: true }),
      ]);
      if (!active) return;
      if (!bannerResult.error && bannerResult.data) setBanners(bannerResult.data);
      if (!productResult.error && productResult.data?.length) setProducts(productResult.data.map((p) => ({ slug: p.slug, name: p.name, category: p.category, description: p.description, image: p.image_url || "/art-order.jpg", priceLabel: p.price_label || "Hubungi admin", popular: ["rss-otomatis-24-jam", "bot-bank-farm"].includes(p.slug), comingSoon: p.is_coming_soon, checkoutType: p.checkout_type })));
      if (!promoResult.error && promoResult.data) {
        setPromotion(promoResult.data);
        setShowPromotion(true);
      }
    }
    loadHomepageContent();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (banners.length < 2) return;
    const id = window.setInterval(() => setBannerIndex((index) => (index + 1) % banners.length), 5000);
    return () => window.clearInterval(id);
  }, [banners.length]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setChatText((value) => (value + 1) % 3);
    }, 2600);
    return () => window.clearInterval(timer);
  }, []);

  const chatMessages = ["Bingung?", "Butuh bantuan?", "Chat CS kami aja!"];

  return (
    <main className="ajra-landing">
      <div className="landing-backdrop" aria-hidden="true" />
      <div className="snow-layer" aria-hidden="true">
        {Array.from({ length: 68 }, (_, i) => (
          <span key={i} className="snow-particle" style={{
            left: `${(i * 29 + 7) % 100}%`,
            animationDelay: `${(i % 19) * -1.35}s`,
            animationDuration: `${3.8 + (i % 6) * 1.05}s`,
            width: `${2 + (i % 5)}px`,
            height: `${2 + (i % 5)}px`,
          }} />
        ))}
      </div>

      <header className="ajra-header">
        <Link className="ajra-brand" href="/"  aria-label="AJRASTORE beranda">
          <Image src="/ajra-logo.jpeg" alt="Logo AJRASTORE" width={58} height={58} priority />
          <span><strong>AJRASTORE</strong><small>LORDS MOBILE SERVICE</small></span>
        </Link>
        <button className="mobile-menu-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Buka navigasi">
          <span /><span /><span />
        </button>
        <nav className={menuOpen ? "ajra-nav nav-open" : "ajra-nav"}>
          <a href="#layanan" onClick={() => setMenuOpen(false)}>Layanan</a>
          <a href="#owner" onClick={() => setMenuOpen(false)}>Tentang Kami</a>
          <a className="nav-cta" href="https://order.ajra.store">ORDER RSS <span></span></a>
        </nav>
      </header>

      {banners.length > 0 && <section className="home-banner-shell section-shell" aria-label="Banner promosi">
        <div className="home-banner-track" style={{ transform: `translateX(-${bannerIndex * 100}%)` }}>
          {banners.map((banner) => <a className="home-banner" href={banner.target_url || "#layanan"} key={banner.id}><Image src={banner.image_url} alt={banner.title || "Banner AJRASTORE"} fill unoptimized sizes="100vw" priority={bannerIndex === 0} /></a>)}
        </div>
        {banners.length > 1 && <div className="home-banner-controls"><button onClick={() => setBannerIndex((bannerIndex - 1 + banners.length) % banners.length)} aria-label="Banner sebelumnya">‹</button><span>{bannerIndex + 1} / {banners.length}</span><button onClick={() => setBannerIndex((bannerIndex + 1) % banners.length)} aria-label="Banner berikutnya">›</button></div>}
      </section>}

      <section className="ajra-hero">
        <div className="hero-copy">
          <div className="hero-kicker"><i /> YOUR LORDS MOBILE PARTNER</div>
          <h1>LEVEL UP YOUR<br /><em>LORDS MOBILE</em><br />EXPERIENCE.</h1>
          <p>Solusi kebutuhan Lords Mobile dalam satu tempat. Order RSS, layanan bot, dan dukungan pelanggan dengan pengalaman yang praktis.</p>
          <div className="hero-actions">
            <a className="primary-cta" href="https://order.ajra.store">ORDER RSS <span></span></a>
            <a className="secondary-cta" href="#layanan">JELAJAHI LAYANAN <span>↓</span></a>
          </div>
          <div className="hero-proof"><span>LORDS MOBILE SERVICE</span><span>CUSTOMER SUPPORT</span></div>
        </div>
        <div className="hero-art-wrap">
          <div className="hero-orbit orbit-a" /><div className="hero-orbit orbit-b" />
          <div className="hero-glow" />
          <Image className="hero-art" src="/art-hero.jpg" alt="Artwork karakter Lords Mobile" width={554} height={554} priority />
          <div className="hero-sticker"><span>AJRA</span><strong>STORE</strong><small>PLAY SMARTER</small></div>
          <div className="hero-floating-chip">RESOURCE & BOT SERVICE</div>
        </div>
        <div className="hero-bottom-label"><span>01 / 03</span><i /> BUILT FOR LORDS MOBILE PLAYERS</div>
      </section>



      <section className="service-section section-shell" id="layanan">
        <div className="section-heading"><div><span className="section-kicker">POPULAR SERVICES</span><h2>PRODUK <em>POPULER.</em></h2></div><p>Layanan yang paling sering digunakan pelanggan AJRASTORE.</p></div>
        <div className="popular-grid">
          {products.filter((p) => p.popular).map((product) => <a className="popular-card" href={product.slug === "rss-otomatis-24-jam" ? "https://order.ajra.store" : "/pasang-bot"} key={product.slug}><div className="popular-image"><Image src={product.image} alt={product.name} fill unoptimized sizes="(max-width:700px) 90vw, 45vw" /></div><div><span>{product.category}</span><h3>{product.name}</h3><p>{product.description}</p><b>LIHAT LAYANAN ↗</b></div></a>)}
        </div>
        <div className="section-heading catalog-heading"><div><span className="section-kicker">AJRASTORE CATALOG</span><h2>KATALOG <em>PRODUK.</em></h2></div><p>Pilih kategori dan layanan sesuai kebutuhan akunmu.</p></div>
        {(["RSS", "GEMS", "BOT", "FULL PRISON", "JASA GB KILLS"] as const).map((category) => <div className="catalog-category" key={category}><h3>{category}</h3><div className="catalog-grid">{products.filter((p) => p.category === category).map((product) => <a className="catalog-card" href={`/produk/${product.slug}`} key={product.slug}><div className="catalog-image"><Image src={product.image} alt={product.name} fill unoptimized sizes="(max-width:700px) 90vw, 30vw" /></div><div className="catalog-card-copy"><span>{product.category}</span><h4>{product.name}</h4><p>{product.description}</p><div><b>{product.priceLabel}</b><strong>{product.comingSoon ? "SEGERA" : "DETAIL PRODUK ↗"}</strong></div></div></a>)}</div></div>)}
      </section>

      <section className="stock-section section-shell">
        <div className="stock-art">
          <Image src="/art-stock.jpg" alt="Artwork Lords Mobile" fill sizes="(max-width: 700px) 90vw, 50vw" />
          <div className="stock-art-shade" />
          <span className="stock-stamp">AJRASTORE<br />COMMUNITY</span>
        </div>
        <div className="stock-copy">
          <span className="section-kicker">COMMUNITY UPDATE</span>
          <h2>STOK AKUN<br /><em>LORDS MOBILE.</em></h2>
          <p>Ikuti channel resmi AJRASTORE untuk melihat informasi stok akun, update terbaru, dan penawaran yang tersedia.</p>
          <a className="primary-cta" href="https://whatsapp.com/channel/0029Vb6L7sZFy72JnilqWA1a" target="_blank" rel="noreferrer">LIHAT STOK AKUN <span></span></a>
        </div>
      </section>

      <section className="owner-section section-shell" id="owner">
        <div className="owner-photo-wrap">
          <Image src="/owner-ajra.jpg" alt="Owner AJRASTORE" fill sizes="(max-width: 700px) 85vw, 40vw" />
          <div className="owner-photo-caption"><span>FOUNDER & OWNER</span><strong>AJRASTORE</strong></div>
        </div>
        <div className="owner-copy">
          <span className="section-kicker">BEHIND THE BRAND</span>
          <h2>DIBANGUN DENGAN<br /><em>SEMANGAT GAMING.</em></h2>
          <p>AJRASTORE hadir untuk membantu kebutuhan pemain Lords Mobile melalui layanan RSS, bot, dan dukungan pelanggan dalam satu ekosistem.</p>
          <div className="owner-signature"><span>THE FOUNDER</span><strong>AJRASTORE</strong></div>
        </div>
      </section>

      <section className="closing-cta section-shell">
        <div><span className="section-kicker">READY TO GET STARTED?</span><h2>LET’S MAKE YOUR<br /><em>NEXT MOVE.</em></h2></div>
        <a className="primary-cta" href="https://order.ajra.store">MULAI ORDER RSS <span></span></a>
      </section>

      <section className="partner-marquee" aria-label="Layanan dan metode pembayaran">
        <div className="partner-marquee-label">EKOSISTEM & METODE PEMBAYARAN</div>
        <div className="partner-marquee-window">
          <div className="partner-marquee-track">
            {[
              ["LORDS MOBILE", "partner-lords"],
              ["LORDSBOT", "partner-bot"],
              ["GoPay", "partner-gopay"],
              ["QRIS", "partner-qris"],
              ["DANA", "partner-dana"],
              ["OVO", "partner-ovo"],
              ["LORDS MOBILE", "partner-lords"],
              ["LORDSBOT", "partner-bot"],
              ["GoPay", "partner-gopay"],
              ["QRIS", "partner-qris"],
              ["DANA", "partner-dana"],
              ["OVO", "partner-ovo"],
            ].map(([name, style], index) => (
              <span className={`partner-wordmark ${style}`} key={`${name}-${index}`}>{name}</span>
            ))}
          </div>
        </div>
      </section>

      <footer className="ajra-footer">
        <div className="footer-main">
          <Link className="footer-brand" href="/" >
            <Image src="/ajra-logo.jpeg" alt="Logo AJRASTORE" width={48} height={48} />
            <span><strong>AJRASTORE</strong><small>LORDS MOBILE SERVICE</small></span>
          </Link>
          <p>Solusi kebutuhan Lords Mobile: pemesanan RSS, layanan bot, dan bantuan pelanggan dalam satu tempat.</p>
          <div className="footer-socials">
            <a href="https://www.instagram.com/ajrastoree?srtk=MXNpdDcyMGVudmZpcA==" target="_blank" rel="noreferrer">INSTAGRAM <b></b></a>
            <a href="https://www.tiktok.com/@ajramarketlm?_r=1&_t=ZS-9BDea145QRg" target="_blank" rel="noreferrer">TIKTOK <b></b></a>
            <a href="https://wa.me/6285885385659" target="_blank" rel="noreferrer">WHATSAPP CS <b></b></a>
          </div>
        </div>
        <div className="footer-bottom">
          <span> {new Date().getFullYear()} AJRASTORE. ALL RIGHTS RESERVED.</span>
          <span>CEPAT • AMAN • TERPERCAYA</span>
        </div>
      </footer>

      <a className="floating-cs" href="https://wa.me/6285885385659?text=Halo%20AJRASTORE%2C%20saya%20butuh%20bantuan." target="_blank" rel="noreferrer" aria-label="Chat customer service AJRASTORE">
        <span className="cs-bubble">{chatMessages[chatText]}</span>
        <span className="cs-glow" />
        <Image src="/art-cs.jpg" alt="Maskot customer service AJRASTORE dengan headset" width={190} height={190} />
        <span className="cs-online"><i /> LIVE SUPPORT</span>
      </a>
    
      {showPromotion && promotion && <div className="promotion-overlay" role="dialog" aria-modal="true" aria-label="Promosi AJRASTORE"><div className="promotion-modal"><button className="promotion-close" onClick={() => { setShowPromotion(false); }} aria-label="Tutup promosi">×</button><a href={promotion.target_url || "#layanan"} onClick={() => { setShowPromotion(false); }}><Image src={promotion.image_url} alt={promotion.title || "Promosi AJRASTORE"} width={900} height={900} unoptimized /></a></div></div>}
</main>
  );
}
