# AJRAGAMING WhatsApp Worker — Baileys

Worker WhatsApp berjalan di VPS menggunakan Baileys. Website Next.js/Vercel tetap menjadi panel admin; QR dan status dibaca melalui API worker yang hanya dapat diakses dengan API key. Kredensial sesi disimpan persisten di `BAILEYS_AUTH_DIR`.

## Environment VPS
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `BAILEYS_API_KEY` — rahasia autentikasi API worker
- `BAILEYS_WEBHOOK_URL` — `https://ajragaming.com/api/webhooks/whatsapp`
- `BAILEYS_WEBHOOK_SECRET` — rahasia untuk webhook masuk
- `BAILEYS_AUTH_DIR` — direktori persisten, default `./auth_info`
- `PORT` — default `3030`; API bind hanya ke `127.0.0.1`

## Environment Vercel (Production)
- `BAILEYS_WORKER_URL` — URL HTTPS reverse proxy menuju port API worker, misalnya `https://wa-worker.ajragaming.com`
- `BAILEYS_API_KEY` — harus sama dengan VPS
- `BAILEYS_WEBHOOK_SECRET` — harus sama dengan VPS

## Menjalankan
```bash
npm install
npm start
```

Pastikan direktori `BAILEYS_AUTH_DIR` berada pada persistent disk dan hanya dapat dibaca user worker. Buat reverse proxy HTTPS menuju `127.0.0.1:3030`; jangan expose port worker langsung ke internet. Gunakan firewall dan secret acak yang kuat. QR pairing dilakukan dari Admin → WhatsApp Auto Order. Setelah tersambung, status menjadi `WORKING`.

Worker mempertahankan antrean `public.whatsapp_notification_outbox`, `public.bot_notification_log`, dan `rss.whatsapp_event_outbox`. Pesan masuk diteruskan ke endpoint webhook website menggunakan `BAILEYS_WEBHOOK_SECRET`.

Catatan: Baileys adalah integrasi tidak resmi WhatsApp Web. Penggunaan dapat terkena pembatasan/putus sesi; gunakan dengan mematuhi ketentuan WhatsApp. Jangan gunakan untuk spam atau pesan massal tanpa persetujuan.


## Catatan integrasi penting
- Worker hanya meneruskan pesan pribadi yang berhasil dipetakan ke JID nomor telepon (`@s.whatsapp.net`). Pesan yang hanya membawa LID (`@lid`) tanpa pasangan nomor telepon dilewati dan dicatat sebagai `[INBOUND_SKIP]`; nomor tidak ditebak.
- Respons HTTP non-2xx dari webhook dicatat sebagai `[INBOUND_FORWARD] webhook rejected message` agar kesalahan secret/deployment terlihat di log PM2.
- QR ditampilkan di terminal VPS dan tetap tersedia melalui endpoint `/qr` untuk panel admin.
- Endpoint worker `/status`, `/qr`, `/start`, dan `/send` semuanya memerlukan header `X-Api-Key`.
