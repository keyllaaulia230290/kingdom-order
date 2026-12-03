# AJRASTORE JualanRSS Redeem Worker

Worker terpisah untuk VPS. Setiap pesanan paid diambil dari `rss.supplier_jobs`, mendapatkan satu supplier key berdasarkan `product_code`, lalu membuka satu page Playwright ke `https://jualanrss.com/redeem`.

## Setup VPS

1. Install Node.js 20+.
2. Salin folder `supplier-worker` ke VPS.
3. `npm install`
4. `npx playwright install --with-deps chromium`
5. Salin `.env.example` menjadi `.env` dan isi variabelnya. Jangan commit `.env`.
6. Jalankan `npm start` (disarankan memakai PM2).

Wajib mengisi `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, dan `SUPPLIER_KEY_ENCRYPTION_SECRET`. Nilai encryption secret harus sama dengan secret yang digunakan aplikasi admin untuk mengenkripsi supplier key. Jangan bagikan service-role key.

## Proses

- Poll antrean setiap 5 detik, satu job dalam satu waktu.
- Mengirim heartbeat ke `rss.worker_heartbeats` setiap 30 detik agar Worker Monitor menampilkan status worker.
- Satu job membuat satu page baru, lalu menutup browser context setelah selesai.
- Jeda 5 detik antar langkah UI.
- Kolom Your Name dan Contact dilewati.
- Setelah Confirm & Redeem, worker menunggu heading sukses `h3[data-i18n="successTitle"]` yang terlihat, lalu mengambil order number dari area konfirmasi.
- Timeout atau hasil yang tidak pasti masuk `MANUAL_REVIEW`; tidak ada retry otomatis agar tidak terjadi redeem ganda.
- Kuota key direservasi atomik di database: satu key per produk, maksimal 20 order.

Jalankan migrasi `supabase/009_supplier_redeem_worker.sql` terlebih dahulu. Uji dengan satu pesanan kecil dan akun supplier yang memang diizinkan.
