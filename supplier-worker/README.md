# AJRAGAMING JualanRSS API Status Worker

Worker VPS ini hanya memantau status pesanan yang sudah dikirim oleh aplikasi melalui JualanRSS REST API. Worker tidak memakai Playwright/Chromium, tidak membaca supplier key, dan tidak pernah mengirim ulang pesanan.

## Setup
1. Gunakan Node.js 20+.
2. Salin folder ini ke VPS.
3. Jalankan `npm install`.
4. Salin `.env.example` menjadi `.env`, lalu isi kredensial Supabase service-role dan akun API JualanRSS.
5. Jalankan `npm start` (disarankan PM2).

## Perilaku
- Poll `rss.supplier_api_submissions` dengan status `submitted`.
- Baca status dari `GET /api/v1/orders/{id}`.
- Update `rss.orders.delivery_status` dan log respons.
- Status supplier yang tidak dikenal hanya dicatat untuk pemeriksaan; tidak diasumsikan sukses.
- Status gagal/ditolak diarahkan ke `manual_review`.
- Tidak ada auto-retry POST order karena dapat menimbulkan order supplier ganda.

## Catatan migrasi
Matikan proses Playwright lama sebelum menjalankan worker ini. Worker ini tidak memproses antrean `rss.supplier_jobs`; pastikan alur pembayaran/checkout baru menggunakan `lib/jualanrss.ts` untuk mengirim pesanan satu kali.
