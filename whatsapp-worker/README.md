# AJRAGAMING WhatsApp Worker — WAHA QR

Worker ini mengirim antrean notifikasi dari `public.whatsapp_notification_outbox`, `public.bot_notification_log`, dan `rss.whatsapp_event_outbox` melalui instance WAHA yang dipasang pada VPS. Pairing WhatsApp dilakukan dengan QR pada Admin → WhatsApp Auto Order.

## Environment
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WAHA_BASE_URL`, `WAHA_API_KEY`, `WAHA_SESSION`.

## Menjalankan
```bash
npm ci
npm start
```

Gunakan persistent storage untuk data sesi WAHA. Jangan membuka port WAHA ke internet tanpa reverse proxy HTTPS, API key kuat, dan proteksi dashboard. Jangan bagikan API key maupun service role key.


## Notifikasi masa aktif bot
Worker juga memproses antrean `public.bot_notification_log` untuk notifikasi informasi bot, pengingat, dan expired yang dibuat dari panel admin. Terapkan migrasi `202612090001_waha_bot_notification_queue.sql` sebelum menjalankan worker versi ini agar status `sending` dan penghitung percobaan tersedia.

Notifikasi yang gagal akan berstatus `failed` dan dapat dimasukkan kembali ke antrean melalui tindakan kirim ulang dari panel admin.
