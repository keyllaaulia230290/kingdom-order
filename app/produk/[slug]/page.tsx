import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { catalogProducts } from "@/lib/catalog";

export function generateStaticParams() { return catalogProducts.map((product) => ({ slug: product.slug })); }

export default async function ProductDetail({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let product = catalogProducts.find((item) => item.slug === slug);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && key) {
    try {
      const client = createClient(url, key, { auth: { persistSession: false } });
      const { data, error } = await client.from("product_catalog").select("slug,name,category,description,image_url,price_label,is_active,is_coming_soon,checkout_type").eq("slug", slug).maybeSingle();
      if (!error && data) product = { slug: data.slug, name: data.name, category: data.category, description: data.description, image: data.image_url || "/art-order.jpg", priceLabel: data.price_label, comingSoon: data.is_coming_soon, checkoutType: data.checkout_type || undefined };
      else if (!error && !data) notFound();
    } catch { /* use bundled catalog fallback while migration is being applied */ }
  }
  if (!product) notFound();
  return <main className="commerce-page"><div className="commerce-shell">
    <Link href="/" className="commerce-back">← AJRASTORE</Link>
    <section className="commerce-detail">
      <div className="commerce-detail-image"><Image src={product.image} alt={product.name} fill unoptimized sizes="(max-width: 760px) 100vw, 50vw" /></div>
      <div className="commerce-detail-copy"><span className="commerce-kicker">{product.category}</span><h1>{product.name}</h1><p>{product.description}</p><strong className="commerce-price">{product.priceLabel}</strong>
        {product.comingSoon ? <div className="commerce-soon">Produk ini akan tersedia pada pembaruan berikutnya.</div> : product.slug === "rss-otomatis-24-jam" ? <a className="commerce-primary" href="https://order.ajra.store">LANJUT KE ORDER RSS</a> : product.slug === "bot-bank-farm" ? <Link className="commerce-primary" href="/pasang-bot">BUKA LAYANAN BOT</Link> : product.checkoutType ? <Link className="commerce-primary" href={`/checkout/${product.slug}`}>LANJUTKAN PEMESANAN</Link> : <div className="commerce-soon">Silakan hubungi customer service untuk informasi pemesanan.</div>}
      </div>
    </section>
  </div></main>;
}
