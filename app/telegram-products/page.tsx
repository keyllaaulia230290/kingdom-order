"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import TelegramPostEmbed from "./telegram-post-embed";
type Item = {
  id: string;
  channel_username: string;
  post_id: number;
  telegram_url: string;
};
export default function TelegramProductsPage() {
  const [items, setItems] = useState<Item[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/telegram-products", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok || !j.success)
          throw new Error(j.error || "Gagal memuat katalog.");
        if (active) setItems(j.data || []);
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);
  return (
    <main className="tg-catalog">
      <header>
        <Link href="/" className="tg-brand">
          AJRAGAMING
        </Link>
        <h1>Katalog Produk</h1>
        <p>Produk langsung dari postingan resmi channel Telegram AJRASTORE.</p>
      </header>
      {loading ? (
        <div className="tg-grid">
          {[1, 2, 3].map((n) => (
            <div className="tg-skeleton" key={n} />
          ))}
        </div>
      ) : error ? (
        <p role="alert" className="tg-error">
          {error}
        </p>
      ) : items.length ? (
        <section className="tg-grid">
          {items.map((x) => (
            <TelegramPostEmbed
              key={x.id}
              username={x.channel_username}
              postId={x.post_id}
            />
          ))}
        </section>
      ) : (
        <p className="tg-empty">Belum ada produk yang ditampilkan.</p>
      )}
    </main>
  );
}
