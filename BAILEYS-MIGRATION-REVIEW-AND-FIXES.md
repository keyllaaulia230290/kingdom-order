# Catatan migrasi Baileys — versi lama

Dokumen ini merupakan catatan historis arsitektur worker berbasis HTTP API key. Untuk versi project terbaru, ikuti `whatsapp-worker/README.md`, `whatsapp-worker/DEPLOY-BAILEYS.md`, dan `supabase/012_account_marketplace_and_message_queue.sql`.

Versi terbaru tidak menggunakan `BAILEYS_API_KEY` atau `BAILEYS_WORKER_URL`. Worker mengambil pesan dan command dari Supabase, menulis status/QR ke Supabase, dan tidak membuka port HTTP publik. `BAILEYS_WEBHOOK_SECRET` tetap digunakan khusus untuk memvalidasi webhook pesan masuk dari worker ke aplikasi.
