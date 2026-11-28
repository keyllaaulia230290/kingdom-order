"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { catalogProducts } from "@/lib/catalog";
import { supabase } from "@/lib/supabase";



const defaultArtwork: Record<string, string> = {
  "rss-otomatis-24-jam": "/products/game-art-1-1.webp",
  "rss-manual": "/products/game-art-2-1.webp",
  "gems-gift-items": "/products/game-art-3-1.webp",
  "bot-bank-farm": "/products/game-art-1-2.webp",
  "bot-help": "/products/game-art-2-2.webp",
  "full-prison-manual": "/products/game-art-1-3.webp",
  "full-prison-auto": "/products/game-art-2-3.webp",
  "gb-kills-manual": "/products/game-art-1-4.webp",
  "gb-kills-auto": "/products/game-art-2-4.webp",
};
const legacyArtwork = ["/art-order.jpg", "/art-bot.jpg", "/art-check.jpg", "/art-hero.jpg", "/art-stock.jpg"];

export default function Home() {
  const [chatText, setChatText] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const defaultBanners = [
    { id: "default-rss", title: "RSS SERVICE", image_url: "/art-order.jpg", target_url: "https://order.ajra.store", description: "Kebutuhan resource Lords Mobile, lebih praktis bersama AJRASTORE.", label: "RESOURCE DELIVERY" },
    { id: "default-bot", title: "BOT SERVICE", image_url: "/art-bot.jpg", target_url: "/pasang-bot", description: "Dukungan bot untuk membantu aktivitas kerajaan dan guild.", label: "SMART GAME SUPPORT" },
    { id: "default-gaming", title: "GAMING SERVICE", image_url: "/art-stock.jpg", target_url: "#keunggulan-akun", description: "Temukan layanan dan dukungan untuk perjalanan gaming-mu.", label: "BUILT FOR PLAYERS" },
  ];
  const [banners, setBanners] = useState<{ id: string; title: string; image_url: string; target_url: string | null; description?: string; label?: string }[]>(defaultBanners);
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
      if (!bannerResult.error && bannerResult.data?.length) {
        setBannerIndex(0);
        setBanners(bannerResult.data.map((item, index) => ({
          ...item,
          description: [
            "Kebutuhan resource Lords Mobile, lebih praktis bersama AJRASTORE.",
            "Dukungan bot untuk membantu aktivitas kerajaan dan guild.",
            "Temukan layanan dan dukungan untuk perjalanan gaming-mu.",
          ][index % 3],
          label: ["RESOURCE DELIVERY", "SMART GAME SUPPORT", "BUILT FOR PLAYERS"][index % 3],
        })));
      }
      if (!productResult.error && productResult.data?.length) setProducts(productResult.data.map((p) => ({ slug: p.slug, name: p.name, category: p.category, description: p.description, image: p.image_url && !legacyArtwork.includes(p.image_url) ? p.image_url : (defaultArtwork[p.slug] || p.image_url || "/art-order.jpg"), priceLabel: p.price_label || "Hubungi admin", popular: ["rss-otomatis-24-jam", "bot-bank-farm"].includes(p.slug), comingSoon: p.is_coming_soon, checkoutType: p.checkout_type || undefined })));
      const hasSeenPromo = sessionStorage.getItem("ajra-promo-seen") === "1";
      if (!hasSeenPromo) {
        const promo = !promoResult.error && promoResult.data
          ? promoResult.data
          : { title: "WELCOME TO AJRASTORE", image_url: "/art-check.jpg", target_url: "https://order.ajra.store" };
        setPromotion(promo);
        window.setTimeout(() => setShowPromotion(true), 1100);
        sessionStorage.setItem("ajra-promo-seen", "1");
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

  useEffect(() => {
    const nodes = document.querySelectorAll<HTMLElement>(".reveal-on-scroll, .reveal-item");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      nodes.forEach((node) => node.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -45px 0px" });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [products]);

  const chatMessages = ["Bingung?", "Butuh bantuan?", "Chat CS kami aja!"];

  return (
    <main className="ajra-landing">
      <div className="landing-backdrop" aria-hidden="true" />




      <section className="ajra-hero reveal-on-scroll">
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



      <section className="home-banner-shell section-shell" aria-label="Banner promosi AJRASTORE">
        <div className="home-banner-track" style={{ transform: `translateX(-${bannerIndex * 100}%)` }}>
          {banners.map((banner, index) => <a className={`home-banner banner-tone-${index % 3}`} href={banner.target_url || "#layanan"} key={banner.id}>
            <Image src={banner.image_url} alt={banner.title || "Banner AJRASTORE"} fill unoptimized sizes="(max-width: 700px) 100vw, 1160px" priority={bannerIndex === index} />
            <span className="banner-shade" />
            <span className="banner-copy"><small>{banner.label || "AJRASTORE FEATURED SERVICE"}</small><strong>{banner.title}</strong><em>{banner.description || "Layanan pilihan untuk pemain Lords Mobile."}</em><b>JELAJAHI LAYANAN <i>↗</i></b></span>
            <span className="banner-index">0{index + 1} / 0{banners.length}</span>
          </a>)}
        </div>
        {banners.length > 1 && <div className="home-banner-controls"><div className="banner-dots">{banners.map((item,index)=><button key={item.id} className={index===bannerIndex?"active":""} onClick={()=>setBannerIndex(index)} aria-label={`Tampilkan banner ${index+1}`} />)}</div><button className="banner-arrow" onClick={() => setBannerIndex((bannerIndex - 1 + banners.length) % banners.length)} aria-label="Banner sebelumnya">‹</button><button className="banner-arrow" onClick={() => setBannerIndex((bannerIndex + 1) % banners.length)} aria-label="Banner berikutnya">›</button></div>}
      </section>


      <section className="service-section section-shell reveal-on-scroll" id="layanan">
        <div className="homepage-panel popular-panel reveal-on-scroll">
          <div className="section-heading"><div><span className="section-kicker">POPULAR SERVICES</span><h2>PRODUK <em>POPULER.</em></h2></div><p>Layanan yang paling sering digunakan pelanggan AJRASTORE.</p></div>
          <div className="popular-grid">
            {products.filter((p) => p.popular).map((product) => <a className="popular-card reveal-item" href={product.slug === "rss-otomatis-24-jam" ? "https://order.ajra.store" : "/pasang-bot"} key={product.slug}><div className="popular-image"><Image src={product.image} alt={product.name} fill unoptimized sizes="(max-width:700px) 90vw, 45vw" /></div><div><span>{product.category}</span><h3>{product.name}</h3><p>{product.description}</p><b>LIHAT LAYANAN ↗</b></div></a>)}
          </div>
        </div>
        <div className="homepage-panel catalog-panel reveal-on-scroll">
          <div className="section-heading catalog-heading"><div><span className="section-kicker">AJRASTORE CATALOG</span><h2>KATALOG <em>PRODUK.</em></h2></div><p>Pilih kategori dan layanan sesuai kebutuhan akunmu.</p></div>
          {(["RSS", "GEMS", "BOT", "FULL PRISON", "JASA GB KILLS"] as const).map((category) => <div className="catalog-category" key={category}><h3>{category}</h3><div className="catalog-grid">{products.filter((p) => p.category === category).map((product) => <a className="catalog-card reveal-item" href={`/produk/${product.slug}`} key={product.slug}><div className="catalog-image"><Image src={product.image} alt={product.name} fill unoptimized sizes="(max-width:700px) 90vw, 30vw" /></div><div className="catalog-card-copy"><span>{product.category}</span><h4>{product.name}</h4><p>{product.description}</p><div><b>{product.priceLabel}</b><strong>{product.comingSoon ? "SEGERA" : "DETAIL PRODUK ↗"}</strong></div></div></a>)}</div></div>)}
        </div>
      </section>

      <section className="stock-section section-shell reveal-on-scroll">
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

      <section className="account-benefits section-shell reveal-on-scroll" id="keunggulan-akun">
        <div className="section-heading">
          <div><span className="section-kicker">TRUSTED ACCOUNT MARKETPLACE</span><h2>KEUNGGULAN JUAL BELI AKUN <em>DI AJRASTORE.</em></h2></div>
          <p>Pengalaman transaksi akun game yang lebih jelas, nyaman, dan didampingi tim AJRASTORE.</p>
        </div>
        <div className="account-benefit-grid">
          <article className="account-benefit-card reveal-item"><span className="benefit-icon" aria-hidden="true">✓</span><div><h3>Verifikasi Akun</h3><p>Informasi akun diperiksa sebelum transaksi agar detail yang diterima pembeli lebih jelas.</p></div></article>
          <article className="account-benefit-card reveal-item"><span className="benefit-icon" aria-hidden="true">✦</span><div><h3>Akun Berkualitas</h3><p>Pilihan akun game dengan detail hero, gear, skin, dan spesifikasi yang dijelaskan pada listing.</p></div></article>
          <article className="account-benefit-card reveal-item"><span className="benefit-icon" aria-hidden="true">◇</span><div><h3>Proses Lebih Aman</h3><p>Alur transaksi dilakukan dengan konfirmasi dan panduan admin pada setiap tahap penting.</p></div></article>
          <article className="account-benefit-card reveal-item"><span className="benefit-icon" aria-hidden="true">◉</span><div><h3>Dukungan Admin</h3><p>Tim AJRASTORE siap membantu pertanyaan seputar informasi akun dan proses transaksi.</p></div></article>
        </div>
        <div className="account-benefit-note"><span>AJRASTORE ACCOUNT SERVICE</span><p>Periksa detail listing dan ketentuan transaksi sebelum melakukan pembayaran. Ketersediaan akun mengikuti stok yang ditampilkan.</p><a href="https://wa.me/6285885385659?text=Halo%20AJRASTORE%2C%20saya%20ingin%20bertanya%20tentang%20jual%20beli%20akun." target="_blank" rel="noreferrer">TANYA ADMIN <b>↗</b></a></div>
      </section>

      <section className="owner-section section-shell reveal-on-scroll" id="owner">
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

      <section className="closing-cta section-shell reveal-on-scroll">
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



      <a className="floating-cs" href="https://wa.me/6285885385659?text=Halo%20AJRASTORE%2C%20saya%20butuh%20bantuan." target="_blank" rel="noreferrer" aria-label="Chat customer service AJRASTORE">
        <span className="cs-bubble">{chatMessages[chatText]}</span>
        <span className="cs-glow" />
        <Image src="/art-cs.jpg" alt="Maskot customer service AJRASTORE dengan headset" width={190} height={190} />
        <span className="cs-online"><i /> LIVE SUPPORT</span>
      </a>
    
      {showPromotion && promotion && <div className="promotion-overlay" role="dialog" aria-modal="true" aria-label="Promosi AJRASTORE" onClick={() => setShowPromotion(false)}><div className="promotion-modal" onClick={(event) => event.stopPropagation()}><button className="promotion-close" onClick={() => setShowPromotion(false)} aria-label="Tutup promosi">×</button><div className="promotion-art"><Image src={promotion.image_url} alt={promotion.title || "Promosi AJRASTORE"} fill unoptimized sizes="(max-width: 700px) 90vw, 440px" /></div><div className="promotion-copy"><span>AJRASTORE SPECIAL UPDATE</span><h2>{promotion.title || "WELCOME TO AJRASTORE"}</h2><p>Temukan layanan resource, bot, dan dukungan Lords Mobile dalam satu tempat.</p><a href={promotion.target_url || "https://order.ajra.store"} onClick={() => setShowPromotion(false)}>JELAJAHI SEKARANG <b>↗</b></a></div></div></div>}
</main>
  );
}
