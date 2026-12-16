# Laporan Pemeriksaan AJRASTORE Overhaul

Tanggal pengerjaan: 16 Desember 2026

## Pemeriksaan yang dijalankan
- Struktur ZIP diekstrak dan dipetakan; file `.env`/secrets dan direktori dependency tidak disertakan ke hasil.
- `node --check whatsapp-worker/src/index.js`: LULUS (syntax JavaScript worker).
- Pemeriksaan parse TypeScript/TSX terpilih dengan `tsc --noResolve`: tidak ditemukan diagnostic syntax TS1xxx; pemeriksaan tipe penuh tidak dapat dilakukan karena paket Next/React/Supabase dan type definitions tidak terpasang.
- `npm ci --ignore-scripts --no-audit --no-fund`: timeout pada batas waktu tool.
- `npm run build`: tidak dapat dijalankan karena `next` belum tersedia setelah install timeout (`next: not found`).

## Belum dapat diverifikasi di lingkungan ini
- Build produksi penuh, lint penuh, dan browser/mobile QA.
- Migrasi Supabase dan kebijakan RLS/Storage di project produksi.
- Upload gambar listing/sold ke Storage produksi.
- Login/register member dengan Supabase Auth produksi, termasuk akun lama.
- Koneksi Baileys, pemindaian QR, pengiriman pesan nyata, webhook inbound, dan retry queue di VPS.
- Vercel Cron untuk penghapusan akun lebih dari 7 hari.

## Langkah wajib sebelum production
1. Jalankan `supabase/012_account_marketplace_and_message_queue.sql` pada Supabase yang benar.
2. Deploy folder `whatsapp-worker` ke VPS dan isi `.env` sesuai `whatsapp-worker/.env.example`; restart PM2.
3. Set `CRON_SECRET` pada Vercel Production dan pastikan `vercel.json` terdeteksi.
4. Jalankan `npm ci`, `npm run build`, dan `npm run lint` di komputer/deployment environment dengan koneksi paket normal.
5. Uji register password baru, login password baru, login OTP untuk akun lama, upload listing dengan banyak foto, filter/sort, detail/lightbox, sold gallery, kirim pesan admin, OTP login, notifikasi order, retry, dan cleanup cron.

Tidak ada migrasi atau perubahan yang dijalankan pada database/VPS/domain produksi dari sesi ini.
