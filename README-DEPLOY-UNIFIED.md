# AJRASTORE Unified — panduan pemasangan

Paket ini menggabungkan source website utama dan Order RSS ke satu aplikasi Next.js.

## Yang sudah dimasukkan

- Website utama AJRASTORE sebagai homepage.
- Order RSS di `/order-rss` (UI, AI Vision Scanner, checkout, Guest Checkout, member, JraPay, tracking dan API pendukung).
- Member portal di `/member`.
- Admin order RSS di `/qolbiajra`, menggunakan sesi admin utama yang sama.
- Menu admin Giveaway di `/calonpengusahasuksessebelum20tahun/giveaway`.
- Halaman publik Giveaway di `/giveaway`.
- Integrasi server-side JualanRSS API untuk submit pesanan setelah pembayaran QRIS/JraPay customer terkonfirmasi.
- Tracking mengambil status supplier dari JualanRSS jika ID order supplier tersedia.
- Halaman RSS Manual, Gems by Gift Items, Bot Tracker dan Grim Reaper dikeluarkan dari katalog homepage.
- Kode worker/automation supplier lama dan file sesi WhatsApp tidak disertakan.

## 1. Backup sebelum mengganti project

1. Backup folder project `Kingdom Order` saat ini.
2. Backup database Supabase.
3. Jangan hapus deployment `order.ajra.store` sebelum versi gabungan lolos pengujian.

## 2. Pasang source code

Ekstrak ZIP ini. Salin seluruh isi folder hasil ekstrak ke root project `Kingdom Order` (folder yang berisi `package.json`). Pilih overwrite untuk file yang sama.

Di PowerShell dari root project:

```powershell
npm install
Copy-Item .env.example .env.local
```

Buka `.env.local`, lalu isi nilai konfigurasi dari environment produksi yang masih berlaku. Jangan commit `.env.local` ke GitHub.

Wajib diperiksa/diisi:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `BUATQRIS_BASE_URL`
- `BUATQRIS_ACCOUNT_ID`
- `BUATQRIS_SECRET_TOKEN`
- `BUATQRIS_SIGNING_SECRET`
- `OPENAI_API_KEY` (untuk AI Vision Scanner)
- `AJRA_ADMIN_API_TOKEN`
- `JUALANRSS_API_URL=https://jualanrss.com`
- `JUALANRSS_USERNAME`
- `JUALANRSS_PASSWORD`

Tambahkan juga environment variable WhatsApp dan supplier-key yang masih digunakan fitur lama sesuai `.env.example`.

**PENTING:** kredensial/JWT JualanRSS dan sesi WhatsApp pernah ikut terkirim di arsip yang diberikan. Minta admin JualanRSS menonaktifkan akses/token lama dan ganti password sebelum mengisi kredensial baru. Buat sesi WhatsApp baru setelah sesi lama dicabut. Jangan salin file kredensial lama ke ZIP atau GitHub.

## 3. Migrasi Supabase

Buka Supabase SQL Editor pada project database yang akan dipakai oleh website utama. Backup database terlebih dahulu, lalu jalankan isi file:

`supabase/ALL-IN-ONE-MIGRATION.sql`

File ini menggabungkan migrasi database website utama dan struktur Order RSS/member/JraPay/Giveaway. Jalankan satu kali dan periksa output SQL Editor. Jangan jalankan pada project Supabase lain yang tidak akan dipakai aplikasi gabungan.

Tabel giveaway baru adalah `giveaway_tickets`. Admin memasukkan nomor tiket, nama, dan WhatsApp secara manual. Nama duplikat diperbolehkan. API publik menyamarkan bagian tengah nomor WhatsApp.

## 4. Uji lokal sebelum deploy

```powershell
npm run build
npm run dev
```

Uji setidaknya:

- Homepage, katalog dan halaman produk.
- `/order-rss`, AI Scanner dan input koordinat manual.
- Guest Checkout.
- Login/registrasi member dan `/member`.
- QRIS, webhook, JraPay dan deposit.
- Tracking pesanan.
- Admin utama dan `/qolbiajra` memakai login admin yang sama.
- Input/edit/hapus tiket Giveaway dan tampilan publik `/giveaway`.
- Order supplier JualanRSS dengan akun reseller yang memiliki saldo Coin cukup.

Lakukan satu transaksi uji dengan nominal/paket kecil dan verifikasi bahwa customer hanya membayar QRIS/JraPay, sedangkan saldo Coin reseller dipotong oleh JualanRSS setelah pembayaran customer terkonfirmasi.

## 5. Deploy Cloudflare

Login Wrangler jika belum:

```powershell
npx wrangler login
```

Pastikan secret di Cloudflare Worker `ajrastore-web` sudah diisi dengan nilai yang sama seperti environment produksi. Secret tidak perlu ditulis di file atau GitHub. Deploy:

```powershell
npm run deploy
```

Pastikan custom domain `www.ajra.store` mengarah ke Worker `ajrastore-web`. Jangan alihkan atau hapus domain `order.ajra.store` sampai pengujian produksi selesai.

## Catatan integrasi JualanRSS

- Endpoint API dipanggil dari backend saja.
- Login menggunakan username/password reseller melalui `/api/v1/auth/login`.
- Pesanan dikirim ke `/api/v1/orders` setelah pembayaran customer dikonfirmasi.
- Harga retail customer tetap dihitung oleh AJRASTORE dari tabel produk lokal.
- Saldo Coin supplier dipotong oleh JualanRSS saat order supplier dibuat.
- Jika supplier gagal/Saldo Coin tidak cukup, pesanan ditandai `manual_review` dan dicatat di `supplier_api_submissions`/`supplier_logs` untuk pemeriksaan admin.
- Helper menghindari pengiriman ganda melalui unique `order_id`. Retry pembayaran/webhook yang sama dapat mencoba kembali submission yang berstatus failed.

## Batasan yang harus diketahui

Paket ini disusun dari source ZIP yang diberikan, tetapi tidak dapat diuji build penuh di lingkungan pembuatan karena instalasi dependency npm tidak berhasil terselesaikan di lingkungan ini. Sebelum produksi, jalankan `npm install` dan `npm run build` pada komputer project. Migrasi Supabase dan transaksi JualanRSS juga harus diuji pada environment staging/backup terlebih dahulu. Jangan menganggap deployment siap produksi sampai semua checklist di atas lolos.

## Update bundle 2 Dec 2026 — revisions 1–8

- Password-reset and registration email redirects use `NEXT_PUBLIC_SITE_URL` (set it to `https://www.ajra.store`). Add the Supabase Auth redirect URLs `https://www.ajra.store/auth/callback` and `https://www.ajra.store/**`.
- Qolbi Ajra admin accepts the existing token session and additionally allows authenticated Supabase users listed in `AJRA_ADMIN_EMAILS`. Add `ajra12684@gmail.com` there; the account must already exist in Supabase Auth and be signed in on the same site. Existing admin token access remains supported.
- RSS member profiles, wallets, wallet deposits, wallet ledger, products and promo codes are read/written in schema `rss`; public bot customer tables are not merged.
- Giveaway has five admin-managed image slots. The public page displays five tilted account-image cards/placeholders.
- RSS target entry is now Paste Target, e.g. `[Jra]Aicnelav K:1725 X:165 Y:715`; no image scanner is used in the RSS order flow.
- RSS KD bands are 1–1959, 1960–1999, and 2001–2011. KD 2000 is rejected. Admin > Qolbi Ajra > Produk & Harga now has a separate price field for each band. Existing base price is a fallback until tier prices are filled.

### Required Supabase step
Run `supabase/UPDATE-ALL-LIST-2026-12-02.sql` in the main Supabase SQL Editor after confirming the migrated `rss` tables exist. Then fill each product's three KD prices in `/qolbiajra/products`. The price values were not supplied in the update request, so the app deliberately does not invent them; blank tier values fall back to the product's existing base price.

### Required environment
`NEXT_PUBLIC_SITE_URL=https://www.ajra.store`
`AJRA_ADMIN_EMAILS=ajra12684@gmail.com`
Keep `AJRA_ADMIN_API_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY` server-side only. Do not put either in a `NEXT_PUBLIC_` variable.


## Supplier JualanRSS Redeem Worker (Playwright)

Sistem supplier API order langsung telah diganti untuk order RSS dengan worker redeem-code. Setelah QRIS webhook atau JraPay mengonfirmasi pembayaran, `rss.confirm_transaction_paid` memasukkan order ke `rss.supplier_jobs`. Admin mengelola satu redeem code aktif per produk (44444, 44442, 44440, 22222) di `/qolbiajra/supplier-keys`; setiap kode memiliki kuota 20 penggunaan dan disimpan terenkripsi.

Sebelum deploy aplikasi, jalankan SQL `supabase/009_supplier_redeem_worker.sql` pada Supabase utama setelah `RSS-SCHEMA-JRAPAY-FIX.sql`. Jangan menjalankan migrasi pada project database lain. Tambahkan `SUPPLIER_KEY_ENCRYPTION_SECRET` ke environment aplikasi dan worker; gunakan nilai hex 64 karakter yang sama di keduanya.

Worker berada di `supplier-worker/` dan harus dijalankan pada VPS terpisah (Playwright Chromium tidak dijalankan di request web/Cloudflare). Lihat `supplier-worker/README.md` untuk instalasi. Worker memakai service-role key di VPS, membuka satu page baru per order, jeda 5 detik antar langkah, melewati field Your Name/Contact, menunggu teks `Order placed!`, mencatat nomor order supplier, lalu menutup page. Timeout/hasil ambigu masuk `MANUAL_REVIEW` dan tidak di-retry otomatis untuk mencegah redeem ganda.

Setelah migrasi, masukkan redeem code supplier untuk tiap produk melalui Admin Qolbi Ajra. Uji satu order kecil dahulu. Jangan aktifkan worker produksi sebelum environment, kuota kode, dan hasil uji diverifikasi.
