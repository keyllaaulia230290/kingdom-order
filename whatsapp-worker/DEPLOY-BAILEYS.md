# Deployment Baileys (menggantikan WAHA)

1. Backup worker lama dan file sesi WAHA. Jangan menghapus container WAHA sampai Baileys tervalidasi.
2. Deploy folder `whatsapp-worker` ke VPS. Jalankan `npm install` lalu `npm start` di bawah process manager (systemd/PM2).
3. Set environment sesuai `.env.example`; gunakan direktori auth persisten dan jangan memasukkan `.env` atau `auth_info` ke Git.
4. Pasang reverse proxy HTTPS subdomain khusus worker ke `127.0.0.1:3030`. Batasi akses dengan firewall; API tetap wajib memakai `X-Api-Key`.
5. Set Vercel Production env `BAILEYS_WORKER_URL`, `BAILEYS_API_KEY`, `BAILEYS_WEBHOOK_SECRET`, lalu redeploy.
6. Scan QR dari Admin → WhatsApp Auto Order. Pastikan status `WORKING`.
7. Uji satu pesan internal dan satu antrean uji. Verifikasi inbound webhook, OTP, notifikasi, serta flow order RSS sebelum mematikan WAHA.

Jangan melakukan order supplier sungguhan saat uji integrasi. Jangan menghapus tabel/migrasi Supabase. Jika pairing gagal, periksa log worker dan konektivitas reverse proxy.
