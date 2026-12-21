"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { catalogProducts } from "@/lib/catalog";
import FlashSale from "@/app/flash-sale";
import LatestAccounts from "@/app/account/latest-accounts";



const defaultArtwork: Record<string, string> = {
  "rss-otomatis-24-jam": "/products/game-art-1-1.webp",
  "bot-bank-farm": "/products/game-art-1-2.webp",
  "bot-help": "/products/game-art-2-2.webp",
  "full-prison-manual": "/products/game-art-1-3.webp",
  "full-prison-auto": "/products/game-art-2-3.webp",
  "gb-kills-manual": "/products/game-art-2-4.webp",
  "bot-war": "/products/game-art-2-2.webp",
};
const legacyArtwork = ["/art-order.jpg", "/art-bot.jpg", "/art-check.jpg", "/art-hero.jpg", "/art-stock.jpg", "/optimized/art-order.webp", "/optimized/art-bot.webp", "/optimized/art-check.webp"];

export default function Home() {
  const defaultBanners = [
    { id: "default-rss", title: "RSS SERVICE", image_url: "/optimized/art-order.webp", target_url: "https://ajragaming.com/", description: "Kebutuhan resource Lords Mobile, lebih praktis bersama AJRAGAMING.", label: "RESOURCE DELIVERY" },
    { id: "default-bot", title: "BOT SERVICE", image_url: "/optimized/art-bot.webp", target_url: "/pasang-bot", description: "Dukungan bot untuk membantu aktivitas kerajaan dan guild.", label: "SMART GAME SUPPORT" },
    { id: "default-gaming", title: "GAMING SERVICE", image_url: "/art-stock.jpg", target_url: "#keunggulan-akun", description: "Temukan layanan dan dukungan untuk perjalanan gaming-mu.", label: "BUILT FOR PLAYERS" },
  ];
  const [banners, setBanners] = useState<{ id: string; title: string; image_url: string; target_url: string | null; description?: string; label?: string }[]>(defaultBanners);
  const [bannerIndex, setBannerIndex] = useState(0);
  const [promotion, setPromotion] = useState<{ image_url: string; target_url: string | null; title: string } | null>(null);
  const [showPromotion, setShowPromotion] = useState(false);
  const [products, setProducts] = useState(catalogProducts);
  const [siteContent, setSiteContent] = useState({ heroTitle: "AJRAGAMING", heroSubtitle: "Layanan Lords Mobile dalam satu ekosistem.", ownerImage: "/optimized/owner-ajra.webp", csImage: "/art-cs.jpg", description: "Solusi kebutuhan Lords Mobile dalam satu tempat.", supportWhatsApp: "6285885385659" });

  useEffect(() => {
    let active = true;
    async function loadHomepageContent() {
      const response = await fetch("/api/homepage", { next: { revalidate: 60 } }).catch(() => null);
      const data = response?.ok ? await response.json().catch(() => ({})) : {};
      if (!active) return;
      const settings = data.settings || {};
      setSiteContent({ heroTitle: settings.site_hero_title || "AJRAGAMING", heroSubtitle: settings.site_hero_subtitle || "Layanan Lords Mobile dalam satu ekosistem.", ownerImage: settings.site_owner_image_url === "/owner-ajra.jpg" ? "/optimized/owner-ajra.webp" : (settings.site_owner_image_url || "/optimized/owner-ajra.webp"), csImage: settings.site_cs_image_url || "/art-cs.jpg", description: settings.site_description || "Solusi kebutuhan Lords Mobile dalam satu tempat.", supportWhatsApp: String(settings.support_whatsapp || "6285885385659").replace(/\D/g, "") });
      if (data.banners?.length) {
        setBannerIndex(0);
        setBanners(data.banners.map((item: {id:string;title:string;image_url:string;target_url:string|null}, index:number) => ({
          ...item,
          description: [
            "Kebutuhan resource Lords Mobile, lebih praktis bersama AJRAGAMING.",
            "Dukungan bot untuk membantu aktivitas kerajaan dan guild.",
            "Temukan layanan dan dukungan untuk perjalanan gaming-mu.",
          ][index % 3],
          label: ["RESOURCE DELIVERY", "SMART GAME SUPPORT", "BUILT FOR PLAYERS"][index % 3],
        })));
      }
      if (data.products?.length) setProducts(data.products.filter((p: {slug:string}) => !["rss-manual", "gems-gift-items", "bot-tracker", "jasa-grim-reaper"].includes(p.slug)).map((p: {slug:string;name:string;category:string;description:string;image_url:string;price_label:string;is_coming_soon:boolean;checkout_type:string|null;is_popular?:boolean;target_url?:string|null}) => ({ slug: p.slug, name: p.name, category: p.category, description: p.description, image: p.image_url && !legacyArtwork.includes(p.image_url) ? p.image_url : (defaultArtwork[p.slug] || p.image_url || "/art-order.jpg"), priceLabel: p.price_label || "Hubungi admin", popular: p.is_popular ?? ["rss-otomatis-24-jam", "bot-bank-farm"].includes(p.slug), comingSoon: p.is_coming_soon, checkoutType: p.checkout_type || undefined, targetUrl:p.target_url || undefined })));
      const hasSeenPromo = sessionStorage.getItem("ajra-promo-seen") === "1";
      if (!hasSeenPromo) {
        const promo = data.promotion
          ? { ...data.promotion, image_url: data.promotion.image_url === "/art-check.jpg" ? "/optimized/art-check.webp" : data.promotion.image_url }
          : { title: "WELCOME TO AJRAGAMING", image_url: "/optimized/art-check.webp", target_url: "https://ajragaming.com/" };
        setPromotion(promo);
        window.setTimeout(() => setShowPromotion(true), 1100);
        sessionStorage.setItem("ajra-promo-seen", "1");
      }
    }
    void loadHomepageContent().catch(() => {});
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (banners.length < 2) return;
    const id = window.setInterval(() => setBannerIndex((index) => (index + 1) % banners.length), 5000);
    return () => window.clearInterval(id);
  }, [banners.length]);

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




      <section className="home-banner-shell section-shell" aria-label="Banner promosi AJRAGAMING">
        <div className="home-banner-track" style={{ transform: `translateX(-${bannerIndex * 100}%)` }}>
          {banners.map((banner, index) => <div className="home-banner" key={banner.id} aria-label={`Banner promosi ${index + 1}`}>
            <Image src={banner.image_url === "/art-order.jpg" ? "/optimized/art-order.webp" : banner.image_url === "/art-bot.jpg" ? "/optimized/art-bot.webp" : banner.image_url} alt="Banner promosi AJRASTORE" fill unoptimized sizes="(max-width: 700px) 100vw, 1160px" priority={bannerIndex === index} />
          </div>)}
        </div>
        {banners.length > 1 && <div className="home-banner-controls"><div className="banner-dots">{banners.map((item,index)=><button key={item.id} className={index===bannerIndex?"active":""} onClick={()=>setBannerIndex(index)} aria-label={`Tampilkan banner ${index+1}`} />)}</div></div>}
      </section>

      <FlashSale />

      <LatestAccounts />


      <section className="service-section section-shell reveal-on-scroll" id="layanan">
        <div className="homepage-panel popular-panel reveal-on-scroll">
          <div className="section-heading"><div><span className="section-kicker">POPULAR SERVICES</span><h2>PRODUK <em>POPULER.</em></h2></div><p>Layanan yang paling sering digunakan pelanggan AJRAGAMING.</p></div>
          <div className="popular-grid">
            {products.filter((p) => p.popular && ["rss-otomatis-24-jam", "bot-bank-farm"].includes(p.slug)).map((product) => <a className="popular-card reveal-item" href={product.targetUrl || (product.slug === "rss-otomatis-24-jam" ? "/order-rss" : "/pasang-bot")} key={product.slug}><div className="popular-image"><Image src={product.image} alt={product.name} fill unoptimized sizes="(max-width:700px) 90vw, 45vw" /></div><div><span>{product.category}</span><h3>{product.name}</h3><p>{product.description}</p><b>LIHAT LAYANAN </b></div></a>)}
            {products.filter((p) => p.popular && !["rss-otomatis-24-jam", "bot-bank-farm"].includes(p.slug)).map((product) => <a className="popular-card reveal-item" href={product.targetUrl || `/produk/${product.slug}`} key={product.slug}><div className="popular-image"><Image src={product.image} alt={product.name} fill unoptimized sizes="(max-width:700px) 90vw, 45vw" /></div><div><span>{product.category}</span><h3>{product.name}</h3><p>{product.description}</p><b>LIHAT LAYANAN </b></div></a>)}
          </div>
        </div>
        <div className="homepage-panel catalog-panel reveal-on-scroll">
          <div className="section-heading catalog-heading catalog-heading-contrast"><div><span className="section-kicker">AJRAGAMING CATALOG</span><h2>KATALOG <em>PRODUK.</em></h2></div><p>Pilih kategori dan layanan sesuai kebutuhan akunmu.</p></div>
          {(["RSS", "BOT", "FULL PRISON", "JASA GB KILLS"] as const).map((category) => <div className="catalog-category" key={category}><h3>{category}</h3><div className="catalog-grid">{products.filter((p) => p.category === category).map((product) => <a className="catalog-card reveal-item" href={`/produk/${product.slug}`} key={product.slug}><div className="catalog-image"><Image src={product.image} alt={product.name} fill unoptimized sizes="(max-width:700px) 50vw, 30vw" /></div><span className="catalog-product-title">{product.name}</span></a>)}</div></div>)}
        </div>
      </section>

      <section className="stock-section section-shell reveal-on-scroll">
        <div className="stock-art">
          <Image src="/art-stock.jpg" alt="Artwork Lords Mobile" fill sizes="(max-width: 700px) 90vw, 50vw" />
          <div className="stock-art-shade" />
          <span className="stock-stamp">ACCOUNT MARKETPLACE</span>
        </div>
        <div className="stock-copy">
          <span className="section-kicker">JUAL BELI AKUN LORDS MOBILE</span>
          <h2>JUAL BELI AKUN<br /><em>LORDS MOBILE.</em></h2>
          <p>{siteContent.heroSubtitle} {siteContent.description} Temukan akun Lords Mobile yang tersedia, lihat detail dan galeri foto, lalu hubungi admin untuk menanyakan ketersediaan.</p>
          <Link className="primary-cta" href="/account">LIHAT STOK AKUN</Link>
        </div>
      </section>

      <section className="account-benefits section-shell reveal-on-scroll" id="keunggulan-akun">
        <div className="section-heading">
          <div><span className="section-kicker">TRUSTED ACCOUNT MARKETPLACE</span><h2>KEUNGGULAN JUAL BELI AKUN <em>DI AJRAGAMING.</em></h2></div>
          <p>Pengalaman transaksi akun game yang lebih jelas, nyaman, dan didampingi tim AJRAGAMING.</p>
        </div>
        <div className="account-benefit-grid">
          <article className="account-benefit-card reveal-item"><span className="benefit-icon" aria-hidden="true">✓</span><div><h3>Verifikasi Akun</h3><p>Informasi akun diperiksa sebelum transaksi agar detail yang diterima pembeli lebih jelas.</p></div></article>
          <article className="account-benefit-card reveal-item"><span className="benefit-icon" aria-hidden="true">✦</span><div><h3>Akun Berkualitas</h3><p>Pilihan akun game dengan detail hero, gear, skin, dan spesifikasi yang dijelaskan pada listing.</p></div></article>
          <article className="account-benefit-card reveal-item"><span className="benefit-icon" aria-hidden="true">◇</span><div><h3>Proses Lebih Aman</h3><p>Alur transaksi dilakukan dengan konfirmasi dan panduan admin pada setiap tahap penting.</p></div></article>
          <article className="account-benefit-card reveal-item"><span className="benefit-icon" aria-hidden="true">◉</span><div><h3>Dukungan Admin</h3><p>Tim AJRAGAMING siap membantu pertanyaan seputar informasi akun dan proses transaksi.</p></div></article>
        </div>
        <div className="account-benefit-note"><span>AJRAGAMING ACCOUNT SERVICE</span><p>Periksa detail listing dan ketentuan transaksi sebelum melakukan pembayaran. Ketersediaan akun mengikuti stok yang ditampilkan.</p><a href="https://wa.me/6285885385659?text=Halo%20AJRAGAMING%2C%20saya%20ingin%20bertanya%20tentang%20jual%20beli%20akun." target="_blank" rel="noreferrer">TANYA ADMIN <b></b></a></div>
      </section>

      <section className="owner-section section-shell reveal-on-scroll" id="owner">
        <div className="owner-photo-wrap">
          <Image src={siteContent.ownerImage} alt="Owner AJRAGAMING" fill sizes="(max-width: 700px) 85vw, 40vw" />
          <div className="owner-photo-caption"><span>FOUNDER & OWNER</span><strong>AJRAGAMING</strong></div>
        </div>
        <div className="owner-copy">
          <span className="section-kicker">BEHIND THE BRAND</span>
          <h2>DIBANGUN DENGAN<br /><em>SEMANGAT GAMING.</em></h2>
          <p>AJRAGAMING hadir untuk membantu kebutuhan pemain Lords Mobile melalui layanan RSS, bot, dan dukungan pelanggan dalam satu ekosistem.</p>
          <div className="owner-signature"><span>THE FOUNDER</span><strong>AJRAGAMING</strong></div>
        </div>
      </section>

      <section className="closing-cta section-shell reveal-on-scroll">
        <div className="closing-copy"><span className="section-kicker">READY TO GET STARTED?</span><h2>LET’S MAKE YOUR<br /><em>NEXT MOVE.</em></h2></div>
        <a className="primary-cta" href="/order-rss">MULAI ORDER RSS <span></span></a>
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



      <a className="floating-cs" href={`https://wa.me/${siteContent.supportWhatsApp}?text=${encodeURIComponent("Halo AJRAGAMING, saya butuh bantuan.")}`} target="_blank" rel="noreferrer" aria-label="Chat customer service AJRAGAMING">
        <span className="cs-bubble">{chatMessages[1]}</span>
        <span className="cs-glow" />
        <Image src={siteContent.csImage} alt="Maskot customer service AJRAGAMING dengan headset" width={190} height={190} />
        <span className="cs-online"><i /> LIVE SUPPORT</span>
      </a>
    
      {showPromotion && promotion && <div className="promotion-overlay" role="dialog" aria-modal="true" aria-label="Promosi AJRAGAMING" onClick={() => setShowPromotion(false)}><div className="promotion-modal" onClick={(event) => event.stopPropagation()}><button className="promotion-close" onClick={() => setShowPromotion(false)} aria-label="Tutup promosi">×</button><div className="promotion-art"><Image src={promotion.image_url} alt={promotion.title || "Promosi AJRAGAMING"} fill unoptimized sizes="(max-width: 700px) 90vw, 560px" /></div><a className="promotion-cta" href="https://ajragaming.com/" onClick={() => setShowPromotion(false)}>JELAJAHI SEKARANG <b></b></a></div></div>}
</main>
  );
}
