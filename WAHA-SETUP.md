# Setup WhatsApp QR (WAHA) untuk AJRAGAMING

## 1. Jalankan WAHA pada VPS
Pasang Docker pada VPS, lalu jalankan image WAHA sesuai dokumentasi resmi. Simpan data sesi pada persistent volume. Atur API key acak yang panjang dan lindungi Dashboard/Swagger dengan autentikasi. Publikasikan melalui domain HTTPS, misalnya `wa.ajragaming.com`, bukan port terbuka tanpa proteksi.

## 2. Environment website
Isi `.env.local`:
- `WAHA_BASE_URL=https://wa.ajragaming.com`
- `WAHA_API_KEY` dengan API key WAHA
- `WAHA_SESSION=default`
- `WAHA_WEBHOOK_SECRET` dengan rahasia acak panjang
- `WAHA_WEBHOOK_URL=https://ajragaming.com/api/webhooks/whatsapp`
- `AJRA_ADMIN_WHATSAPP=62...`
- `MEMBER_OTP_SECRET` dengan rahasia acak minimal 32 karakter

## 3. Worker
Salin `whatsapp-worker/.env.example` menjadi `whatsapp-worker/.env`, isi URL WAHA dan kredensial Supabase. Jalankan `npm ci` lalu `npm start` di folder `whatsapp-worker`. Jalankan worker sebagai service yang otomatis hidup kembali setelah reboot.

## 4. Pairing QR
Buka Admin → WhatsApp Auto Order → Mulai / Refresh Koneksi. Saat status `SCAN_QR_CODE`, pindai QR melalui WhatsApp → Perangkat tertaut. Status akan berubah setelah sesi tersambung.

## 5. Webhook
WAHA harus mengirim event `message` ke `WAHA_WEBHOOK_URL` dengan custom header `X-Ajra-Waha-Secret` yang sama dengan `WAHA_WEBHOOK_SECRET`. Pastikan URL website dapat dijangkau dari VPS WAHA.

## Catatan
WAHA menggunakan koneksi WhatsApp Web non-resmi, bukan WhatsApp Business Platform resmi. Stabilitas dan kepatuhan terhadap ketentuan WhatsApp tidak dijamin. Gunakan untuk percakapan dan notifikasi yang diharapkan pelanggan; hindari pesan massal atau spam. Jangan letakkan API key, service role key, atau rahasia lain di kode frontend.
