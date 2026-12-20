'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import styles from './latest-accounts.module.css';

type Listing = {
  id: string;
  account_code: string;
  title: string;
  price: number;
  image_urls: string[];
  max_kingdom: number | null;
  born_kingdom: number | null;
};

const money = (value: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);

export default function LatestAccounts() {
  const [items, setItems] = useState<Listing[]>([]);
  const [index, setIndex] = useState(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  const suppressClickTimer = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch('/api/accounts?latest=1', { cache: 'no-store' });
        if (!response.ok) return;
        const json = await response.json();
        if (!active) return;
        const nextItems: Listing[] = Array.isArray(json.data) ? json.data.slice(0, 3) : [];
        setItems(nextItems);
        setIndex((current) => nextItems.length ? current % nextItems.length : 0);
      } catch {
        // Keep the last successfully loaded database listings visible during a brief network issue.
      }
    };

    void load();
    const poll = window.setInterval(() => void load(), 60000);
    return () => {
      active = false;
      window.clearInterval(poll);
    };
  }, []);

  useEffect(() => {
    if (items.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % items.length), 5000);
    return () => window.clearInterval(timer);
  }, [items.length]);

  useEffect(() => () => {
    if (suppressClickTimer.current !== null) window.clearTimeout(suppressClickTimer.current);
  }, []);

  if (!items.length) return null;

  const move = (direction: number) => {
    setIndex((current) => (current + direction + items.length) % items.length);
  };
  const previousIndex = (index - 1 + items.length) % items.length;

  function finishSwipe(event: React.TouchEvent<HTMLDivElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || !event.changedTouches.length) return;

    const deltaX = event.changedTouches[0].clientX - start.x;
    const deltaY = event.changedTouches[0].clientY - start.y;
    if (Math.abs(deltaX) < 44 || Math.abs(deltaX) <= Math.abs(deltaY) || items.length < 2) return;

    move(deltaX < 0 ? 1 : -1);
    suppressClick.current = true;
    if (suppressClickTimer.current !== null) window.clearTimeout(suppressClickTimer.current);
    suppressClickTimer.current = window.setTimeout(() => {
      suppressClick.current = false;
      suppressClickTimer.current = null;
    }, 350);
  }

  return (
    <section className={`latest-accounts section-shell ${styles.section}`} aria-label="Listing akun terbaru">
      <div className={styles.heading}>
        <div>
          <span>MARKETPLACE UPDATE</span>
          <h2>AKUN <em>TERBARU.</em></h2>
        </div>
        <Link href="/account">Lihat semua stok <span aria-hidden="true">→</span></Link>
      </div>

      <div
        className={styles.stage}
        aria-roledescription="carousel"
        aria-label="Tiga listing akun terbaru"
        onTouchStart={(event) => {
          if (suppressClickTimer.current !== null) window.clearTimeout(suppressClickTimer.current);
          suppressClickTimer.current = null;
          suppressClick.current = false;
          if (event.touches.length === 1) {
            touchStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY };
          }
        }}
        onTouchEnd={finishSwipe}
        onTouchCancel={() => { touchStart.current = null; }}
        onClickCapture={(event) => {
          if (suppressClick.current) {
            event.preventDefault();
            event.stopPropagation();
            suppressClick.current = false;
            if (suppressClickTimer.current !== null) window.clearTimeout(suppressClickTimer.current);
            suppressClickTimer.current = null;
          }
        }}
      >
        {items.map((item, itemIndex) => {
          const position = itemIndex === index ? 'center' : itemIndex === previousIndex ? 'left' : 'right';
          return (
            <Link
              href={`/account/${item.id}`}
              className={`${styles.tile} ${styles[position]}`}
              key={item.id}
              aria-label={`ID listing ${item.account_code}, ${item.title}, ${money(item.price)}`}
              aria-current={position === 'center' ? 'true' : undefined}
            >
              <div className={styles.image}>
                {item.image_urls?.[0] ? (
                  <Image src={item.image_urls[0]} alt={item.title} fill sizes="(max-width:700px) 74vw, 460px" loading="lazy" unoptimized />
                ) : <span>Foto belum tersedia</span>}
              </div>
              <div className={styles.info}>
                <small className={styles.listingId}>ID LISTING <b>{item.account_code}</b></small>
                <h3>{item.title}</h3>
                <strong className={styles.price}>{money(item.price)}</strong>
                <div className={styles.specs}>
                  <span><small>MAX KD</small><b>{item.max_kingdom ?? '-'}</b></span>
                  <span><small>BORN KD</small><b>{item.born_kingdom ?? '-'}</b></span>
                </div>
                <span className={styles.detail}>Lihat detail akun <b aria-hidden="true">→</b></span>
              </div>
            </Link>
          );
        })}
      </div>

      <div className={styles.controls} aria-label="Navigasi carousel akun">
        <button type="button" className={styles.arrow} aria-label="Akun sebelumnya" disabled={items.length < 2} onClick={() => move(-1)}>‹</button>
        <div className={styles.indicators}>
          {items.map((item, itemIndex) => (
            <button
              type="button"
              key={item.id}
              className={`${styles.indicator} ${itemIndex === index ? styles.active : ''}`}
              aria-label={`Tampilkan listing ${item.account_code}`}
              aria-current={itemIndex === index ? 'true' : undefined}
              onClick={() => setIndex(itemIndex)}
            />
          ))}
        </div>
        <button type="button" className={styles.arrow} aria-label="Akun berikutnya" disabled={items.length < 2} onClick={() => move(1)}>›</button>
      </div>
    </section>
  );
}
