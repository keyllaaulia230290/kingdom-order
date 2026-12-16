# Deploy Worker WhatsApp berbasis Supabase Queue

1. Backup direktori worker dan `BAILEYS_AUTH_DIR` lama. Jangan hapus sesi lama.
2. Jalankan migrasi `supabase/012_account_marketplace_and_message_queue.sql` pada Supabase AJRASTORE.
3. Deploy folder `whatsapp-worker` terbaru ke VPS.
4. Isi `.env` worker dengan `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BAILEYS_WEBHOOK_URL`, `BAILEYS_WEBHOOK_SECRET`, dan `BAILEYS_AUTH_DIR`.
5. Install dependency dan restart PM2:
   ```bash
   npm install
   pm2 restart ajrastore-whatsapp --update-env
   ```
   Jika nama proses berbeda, gunakan nama proses yang ada di `pm2 list`.
6. Pastikan log worker menunjukkan koneksi Supabase berhasil. Buka Admin → WhatsApp Auto Order; status dan QR dibaca dari Supabase.
7. Kirim satu pesan uji dari panel admin. Periksa `public.whatsapp_message_outbox`: status harus bergerak dari `pending` ke `sending`, lalu `sent`.
8. Uji pesan masuk, OTP login lama, notifikasi order, dan seluruh alur order RSS sebelum menyatakan produksi siap.

Tidak perlu membuka port worker ke internet, menambahkan reverse proxy, `BAILEYS_API_KEY`, atau `BAILEYS_WORKER_URL`. Jangan pernah mengirim `SUPABASE_SERVICE_ROLE_KEY` atau `BAILEYS_WEBHOOK_SECRET` melalui chat/GitHub.
