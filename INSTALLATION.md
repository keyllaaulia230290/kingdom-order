# Instalasi AJRAGAMING

## 1. Persiapan
- Node.js 22 LTS atau versi 20+ yang didukung dependency.
- Akun Cloudflare dan Supabase project yang digunakan source.
- VPS untuk menjalankan WAHA dengan Docker dan penyimpanan sesi persisten.
- Akun JualanRSS API dan project KiPay. BuatQRIS hanya dipertahankan sementara untuk invoice lama.

## 2. Instalasi source
1. Extract ZIP ke folder project.
2. Salin `.env.example` menjadi `.env.local`.
3. Isi environment server/client sesuai daftar di bawah. Jangan masukkan service-role key, access token, app secret, atau payment secret ke variabel `NEXT_PUBLIC_*`.
4. Jalankan `npm ci`.
5. Jalankan `npm run lint` dan `npm run build`.

## 3. Environment penting
- `NEXT_PUBLIC_SITE_URL=https://ajragaming.com`
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `AJRA_ADMIN_API_TOKEN`, `AJRA_ADMIN_EMAILS`
- `MEMBER_OTP_SECRET` (random minimal 32 karakter)
- `WAHA_BASE_URL`, `WAHA_API_KEY`, `WAHA_SESSION`, `WAHA_WEBHOOK_SECRET`, `WAHA_WEBHOOK_URL`
- `MEMBER_OTP_SECRET` untuk OTP member.
- `JUALANRSS_API_URL`, `JUALANRSS_USERNAME`, `JUALANRSS_PASSWORD`
- `KIPAY_BASE_URL=https://api.kipay.biz.id`, `KIPAY_API_KEY`, `KIPAY_WEBHOOK_SECRET` (server-side only).
- Kredensial BuatQRIS lama hanya diperlukan sementara untuk pengecekan invoice lama yang belum selesai.
- `AJRA_ADMIN_WHATSAPP`

## 4. Supabase migrations
Jalankan migration yang belum pernah diterapkan, berurutan sesuai nama file di `supabase/migrations/`. Untuk paket perubahan 8 Desember, setelah migration sebelumnya terpasang, jalankan:
- `202612080001_ajragaming_cashback_10_and_cloud_whatsapp.sql (isinya hanya pengaturan cashback; tidak memerlukan konfigurasi Meta)`
- `202612080002_member_optional_email.sql`

Jangan menjalankan ulang migration non-idempotent tanpa memeriksa isinya. Pastikan schema `rss` tersedia dan PostgREST sudah reload. Tambahkan migration `202612160001_kipay_qris_migration.sql` untuk kolom nominal provider di manual order.

## 5. WhatsApp WAHA (QR)
Ikuti `WAHA-SETUP.md`. Jalankan WAHA pada VPS, aktifkan API key, persistent storage, HTTPS, dan webhook ke `https://ajragaming.com/api/webhooks/whatsapp`. Di Admin → WhatsApp Auto Order, klik Mulai / Refresh Koneksi lalu scan QR melalui WhatsApp → Perangkat tertaut.

Worker notifikasi:
1. Salin `whatsapp-worker/.env.example` menjadi `whatsapp-worker/.env`.
2. Isi `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WAHA_BASE_URL`, `WAHA_API_KEY`, dan `WAHA_SESSION`.
3. Jalankan `npm ci` lalu `npm start` di folder `whatsapp-worker`.
4. Jalankan sebagai service PM2 dan simpan konfigurasi proses.

## 6. Supplier JualanRSS API
1. Salin `supplier-worker/.env.example` menjadi `supplier-worker/.env`.
2. Isi kredensial Supabase dan akun JualanRSS API.
3. Jalankan `npm ci` dan `npm start`.
4. Gunakan PM2 untuk service worker supplier API.
5. Jangan jalankan worker Playwright lama bersamaan dengan worker API pada antrean yang sama.

## 7. Pindah domain ke ajragaming.com
Perubahan source tidak otomatis mengubah DNS atau domain Cloudflare. Sebelum cutover:
1. Tambahkan `ajragaming.com` dan `www.ajragaming.com` ke Cloudflare Pages/Workers project yang benar.
2. Set `ajragaming.com` sebagai primary domain dan redirect `www.ajragaming.com` ke apex bila diinginkan.
3. Periksa DNS, SSL/TLS, redirects, dan callback URL.
4. Di Supabase Authentication → URL Configuration, set Site URL `https://ajragaming.com` dan tambahkan `https://ajragaming.com/auth/callback` serta `https://ajragaming.com/**`.
5. Pastikan WAHA mengirim webhook ke `https://ajragaming.com/api/webhooks/whatsapp`.
6. Atur webhook KiPay ke `https://ajragaming.com/api/webhooks/kipay`.
7. Uji login OTP, checkout QRIS, JraPay, notifikasi, supplier order, dan halaman admin sebelum memindahkan trafik.
8. Pertahankan domain lama sementara sebagai redirect ke domain baru sampai semua alur diverifikasi.

## 8. Catatan keamanan
- Jangan commit `.env.local`, `whatsapp-worker/.env`, `supplier-worker/.env`, atau file kredensial.
- Jangan mengirim secret ke chat.
- Jangan mengganti `SUPPLIER_KEY_ENCRYPTION_SECRET` lama jika key supplier yang ada dienkripsi dengannya.
- Jangan kirim password akun game/Gmail melalui form publik atau WhatsApp biasa.
