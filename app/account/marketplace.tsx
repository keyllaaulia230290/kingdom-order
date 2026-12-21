'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import styles from './marketplace.module.css';

type Listing = {
  id: string;
  account_code: string;
  title: string;
  price: number;
  max_kingdom: number | null;
  born_kingdom: number | null;
  description: string;
  image_urls: string[];
  created_at: string;
  updated_at: string;
};

type Sold = { id: string; image_url: string; created_at: string };

const money = (value: number) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);

const timeAgo = (value: string) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 1) return 'baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} jam lalu`;
  return `${Math.floor(minutes / 1440)} hari lalu`;
};

export default function AccountMarketplace({ status }: { status: 'available' | 'sold' }) {
  const [items, setItems] = useState<Listing[]>([]);
  const [sold, setSold] = useState<Sold[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [min, setMin] = useState('');
  const [max, setMax] = useState('');
  const [minKd, setMinKd] = useState('');
  const [maxKd, setMaxKd] = useState('');
  const [minBorn, setMinBorn] = useState('');
  const [maxBorn, setMaxBorn] = useState('');
  const [sort, setSort] = useState('newest');

  useEffect(() => {
    let live = true;
    const params = new URLSearchParams({
      page: String(page),
      sort: sort === 'cheap' ? 'cheapest' : sort === 'expensive' ? 'expensive' : 'newest',
    });
    if (search.trim()) params.set('q', search.trim());
    if (min) params.set('minPrice', min);
    if (max) params.set('maxPrice', max);
    if (minKd) params.set('minKd', minKd);
    if (maxKd) params.set('maxKd', maxKd);
    if (minBorn) params.set('minBorn', minBorn);
    if (maxBorn) params.set('maxBorn', maxBorn);

    const url = status === 'sold' ? '/api/accounts/sold' : `/api/accounts?${params}`;
    fetch(url, { cache: 'no-store' })
      .then((response) => response.json())
      .then((json) => {
        if (!live) return;
        if (status === 'sold') {
          setSold(json.data || []);
        } else {
          setItems(json.data || []);
          setTotal(Number(json.count || 0));
        }
      })
      .catch(() => {})
      .finally(() => live && setLoading(false));

    return () => {
      live = false;
    };
  }, [status, page, search, min, max, minKd, maxKd, minBorn, maxBorn, sort]);

  const filterChanged = (setter: (value: string) => void) => (value: string) => {
    setLoading(true);
    setPage(1);
    setter(value);
  };
  const changePage = (next: number) => {
    setLoading(true);
    setPage(next);
  };
  const pages = Math.max(1, Math.ceil(total / 10));

  return (
    <main className="account-market">
      <header className="account-market-head">
        <Link href="/" className="account-brand">AJRASTORE</Link>
        <h1>{status === 'sold' ? 'Akun Sold' : 'Akun Lords Mobile'}</h1>
        <p>{status === 'sold' ? 'Dokumentasi akun yang telah terjual.' : 'Temukan akun yang sesuai dengan kebutuhanmu.'}</p>
        <nav>
          <Link className={status === 'available' ? 'active' : ''} href="/account">Lihat Stok Akun</Link>
          <Link className={status === 'sold' ? 'active' : ''} href="/account/sold">Lihat Akun Sold</Link>
        </nav>
      </header>

      {status === 'available' ? (
        <>
          <div className="account-count">
            {total.toLocaleString('id-ID')} akun tersedia ·{' '}
            {items[0] ? `diperbarui ${timeAgo(items[0].updated_at || items[0].created_at)}` : 'belum ada listing'}
          </div>
          <section className="account-filters">
            <label className="account-search-label">Cari nama atau kode akun
              <input type="search" value={search} onChange={(event) => filterChanged(setSearch)(event.target.value)} placeholder="Cari listing..." />
            </label>
            <label>Harga minimum<input type="number" min="0" value={min} onChange={(event) => filterChanged(setMin)(event.target.value)} placeholder="Dari harga" /></label>
            <label>Harga maksimum<input type="number" min="0" value={max} onChange={(event) => filterChanged(setMax)(event.target.value)} placeholder="Sampai harga" /></label>
            <label>Max Kingdom dari<input type="number" value={minKd} onChange={(event) => filterChanged(setMinKd)(event.target.value)} placeholder="KD minimum" /></label>
            <label>Max Kingdom sampai<input type="number" value={maxKd} onChange={(event) => filterChanged(setMaxKd)(event.target.value)} placeholder="KD maksimum" /></label>
            <label>Born Kingdom dari<input type="number" value={minBorn} onChange={(event) => filterChanged(setMinBorn)(event.target.value)} placeholder="KD minimum" /></label>
            <label>Born Kingdom sampai<input type="number" value={maxBorn} onChange={(event) => filterChanged(setMaxBorn)(event.target.value)} placeholder="KD maksimum" /></label>
            <label>Urutkan
              <select value={sort} onChange={(event) => filterChanged(setSort)(event.target.value)}>
                <option value="newest">Terbaru</option>
                <option value="cheap">Termurah</option>
                <option value="expensive">Termahal</option>
              </select>
            </label>
          </section>

          {loading ? (
            <p aria-live="polite">Memuat stok akun...</p>
          ) : items.length ? (
            <section className="account-grid">
              {items.map((item) => (
                <Link className={styles.card} href={`/account/${item.id}`} key={item.id}>
                  <div className={styles.image}>
                    {item.image_urls?.[0] ? (
                      <Image src={item.image_urls[0]} alt={item.title} width={1200} height={900} sizes="(max-width:700px) 50vw, 25vw" loading="lazy" unoptimized />
                    ) : <span>Foto belum tersedia</span>}
                  </div>
                  <div className={styles.cardBody}>
                    <div className={styles.listingId}><span>ID LISTING</span><strong>{item.account_code}</strong></div>
                    <h2>{item.title}</h2>
                    <strong className={styles.price}>{money(item.price)}</strong>
                    <div className={styles.specs}>
                      <span><small>MAX KD</small><b>{item.max_kingdom ?? '-'}</b></span>
                      <span><small>BORN KD</small><b>{item.born_kingdom ?? '-'}</b></span>
                    </div>
                  </div>
                </Link>
              ))}
            </section>
          ) : <p className="account-empty">Belum ada akun yang sesuai dengan filter.</p>}

          {!loading && total > 10 && (
            <nav className="account-pagination" aria-label="Pagination stok akun">
              <button type="button" disabled={page <= 1} onClick={() => changePage(Math.max(1, page - 1))}>Sebelumnya</button>
              <span>Halaman <b>{page}</b> dari {pages}</span>
              <div>
                {Array.from({ length: Math.min(pages, 5) }, (_, index) => {
                  const first = Math.min(Math.max(1, page - 2), Math.max(1, pages - 4));
                  const number = first + index;
                  return <button type="button" key={number} aria-current={number === page ? 'page' : undefined} onClick={() => changePage(number)}>{number}</button>;
                })}
              </div>
              <button type="button" disabled={page >= pages} onClick={() => changePage(Math.min(pages, page + 1))}>Selanjutnya</button>
            </nav>
          )}
        </>
      ) : loading ? (
        <p>Memuat galeri...</p>
      ) : (
        <section className="account-sold-grid">
          {sold.map((item) => <Image key={item.id} src={item.image_url} alt="Akun Lords Mobile terjual" width={480} height={320} sizes="(max-width:700px) 90vw, 33vw" loading="lazy" unoptimized />)}
        </section>
      )}

      <footer className="account-market-footer">AjraStore is an independent seller and is not affiliated with, endorsed by, or partnered with IGG (I Got Games).</footer>
    </main>
  );
}
