# AJRASTORE WhatsApp Worker — Baileys + Supabase Queue

Worker berjalan di VPS dan terhubung langsung ke Supabase. Aplikasi Next.js tidak memanggil endpoint kirim publik, tidak memerlukan `BAILEYS_API_KEY`, dan tidak memerlukan `BAILEYS_WORKER_URL`.

## Environment VPS
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` — kunci server-side, simpan hanya di `.env` VPS.
- `BAILEYS_WEBHOOK_URL` — `https://ajragaming.com/api/webhooks/whatsapp`
- `BAILEYS_WEBHOOK_SECRET` — secret untuk mengautentikasi pesan masuk ke webhook aplikasi.
- `BAILEYS_AUTH_DIR` — direktori sesi persisten, default `./auth_info`.
- `POLL_INTERVAL_MS` — default 4000.
- `BATCH_SIZE` — default 10.

## Environment Vercel
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` — server-side only.
- `BAILEYS_WEBHOOK_SECRET` — harus sama dengan VPS.

## Cara kerja
1. Website menulis pesan ke `public.whatsapp_message_outbox`.
2. Worker VPS mengambil antrean langsung dari Supabase, mengirim melalui Baileys, lalu memperbarui status `pending`, `sending`, `sent`, atau `failed`.
3. Panel admin membaca status koneksi/QR dari `public.whatsapp_worker_state`.
4. Tombol sambungkan membuat command di `public.whatsapp_worker_commands`; worker mengambil command tersebut.
5. Pesan masuk diteruskan ke webhook website dengan `BAILEYS_WEBHOOK_SECRET`.

## Menjalankan
```bash
npm install
npm start
```
Gunakan PM2/systemd dan direktori sesi persisten. Tidak perlu Caddy/reverse proxy atau port publik untuk worker. Worker hanya perlu koneksi keluar ke Supabase dan WhatsApp.

Baileys adalah integrasi tidak resmi WhatsApp Web. Sesi dapat terputus atau terkena pembatasan; gunakan secara wajar, hanya untuk komunikasi yang diharapkan pelanggan, dan patuhi ketentuan WhatsApp.
