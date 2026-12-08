# Deploy AJRASTORE ke Cloudflare Workers melalui OpenNext

Project ini menggunakan Next.js App Router dan Supabase server-side. Gunakan adapter OpenNext untuk Cloudflare Workers; jangan deploy folder `.next` langsung ke Cloudflare Pages.

## 1. Install adapter pada project lokal

Jalankan di folder project:

```bash
npm install @opennextjs/cloudflare
npm install --save-dev wrangler
```

File `open-next.config.ts` dan `wrangler.jsonc` sudah disertakan sebagai konfigurasi awal. Pastikan nama Worker pada `wrangler.jsonc` sesuai nama Worker yang akan dibuat di akun Cloudflare.

## 2. Build dan preview

```bash
npx opennextjs-cloudflare build
npx opennextjs-cloudflare preview
```

Periksa seluruh route, upload Supabase Storage, QRIS create/status polling, dan dashboard admin di preview sebelum deploy.

## 3. Set secrets di Cloudflare

Tambahkan seluruh environment variable dari `.env.example` melalui Worker Settings > Variables and Secrets. Jangan commit `.env.local`, service-role key, BuatQris token, WhatsApp access token, atau admin token.

Minimal untuk fitur lama: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `BQ_ACCOUNT_ID`, `BQ_SECRET_TOKEN`.

Untuk WhatsApp QR, set `WhatsApp Cloud API_BASE_URL`, `WhatsApp Cloud API_API_KEY`, `WhatsApp Cloud API_SESSION`, `WhatsApp Cloud API_WEBHOOK_SECRET`, `WhatsApp Cloud API_WEBHOOK_URL`, dan `AJRA_ADMIN_WHATSAPP`. WhatsApp Cloud API berjalan di VPS terpisah; lihat `WhatsApp Cloud API-SETUP.md`.

## 4. Deploy

```bash
npx opennextjs-cloudflare deploy
```

## Catatan kompatibilitas

- Gunakan Node.js compatibility flag yang sudah disetel di `wrangler.jsonc`.
- Supabase Storage tetap menjadi penyimpanan media dan screenshot; tidak ada binding R2 yang diperlukan.
- Konfigurasi ini adalah baseline OpenNext. Akun Cloudflare, nama Worker, domain, dan secrets tetap harus disetel di dashboard Cloudflare.
- BuatQris belum memiliki kontrak webhook yang tersedia pada source. Checkout manual memeriksa status melalui endpoint status yang sudah digunakan project lama. Jangan membuat endpoint webhook berdasarkan tebakan.
