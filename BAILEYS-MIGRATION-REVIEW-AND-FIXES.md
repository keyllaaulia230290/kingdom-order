# AJRAGAMING Baileys Migration — Review & Fixes

Paket ini merupakan revisi terhadap ZIP migrasi yang diunggah. Perubahan dilakukan pada source code; belum ada akses ke VPS, Vercel, Supabase, Cloudflare, atau laptop pengguna untuk melakukan deployment langsung.

## Perbaikan
1. Menyamakan nama helper provider WhatsApp menjadi Baileys pada API session dan webhook (menghapus penamaan fungsi WAHA yang masih tertinggal di jalur aktif).
2. Memperbaiki inbound message handler agar tidak mengubah ID `@lid` menjadi nomor telepon palsu.
3. Menggunakan `remoteJidAlt` / `participantAlt` jika Baileys menyediakan pasangan JID nomor telepon.
4. Mencatat pesan yang tidak dapat dipetakan sebagai `[INBOUND_SKIP]` dan mencatat respons webhook non-2xx beserta status HTTP.
5. Menambahkan try/catch per pesan agar satu pesan bermasalah tidak menghentikan pemrosesan pesan berikutnya.
6. Menampilkan QR di terminal VPS, sekaligus mempertahankan QR Data URL untuk endpoint panel admin.
7. Memperbarui dokumentasi worker mengenai perilaku LID dan diagnosa webhook.

## Hal yang perlu diketahui
- Pesan dari LID yang tidak memiliki pasangan nomor telepon tetap dilewati. Ini disengaja agar pesan tidak salah masuk ke percakapan pelanggan lain.
- Log `stream:error 515` dan `Timed Out` pada init query bukan sesuatu yang dapat dipastikan selesai hanya dengan perubahan handler. Perlu dipantau setelah deploy.
- Flow pembayaran, BuatQRIS, supplier JualanRSS, Supabase, dan pengiriman pesan live belum dapat diuji dari ZIP saja.
- Baileys adalah integrasi tidak resmi WhatsApp Web dan dapat mengalami pemutusan sesi atau pembatasan akun.

## Deployment aman
1. Backup folder worker aktif dan `auth_info`. Jangan menghapus `auth_info`.
2. Deploy source website yang sudah direvisi ke GitHub/Vercel.
3. Deploy `whatsapp-worker` yang sudah direvisi ke VPS.
4. Pertahankan nilai `BAILEYS_WEBHOOK_URL`, `BAILEYS_WEBHOOK_SECRET`, dan `BAILEYS_API_KEY` yang cocok antara VPS dan Vercel. Jika API key pernah ditempel di chat/terminal publik, rotasi di kedua tempat.
5. Pastikan HTTPS `https://wa-worker.ajragaming.com` valid sebelum mengatur `BAILEYS_WORKER_URL` di Vercel.
6. Restart worker dengan PM2 setelah backup: `pm2 restart ajragaming-baileys --update-env`.
7. Uji `/status`, kirim satu pesan pribadi dari nomor uji, lalu periksa `pm2 logs ajragaming-baileys --lines 100` dan log fungsi webhook Vercel.
8. Jangan melakukan transaksi supplier sungguhan saat uji. Jangan matikan WAHA sampai inbound, outbound, OTP, notifikasi, dan flow pembayaran teruji.

## Environment
VPS:
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `BAILEYS_API_KEY`
- `BAILEYS_WEBHOOK_URL`
- `BAILEYS_WEBHOOK_SECRET`
- `BAILEYS_AUTH_DIR`
- `PORT`

Vercel Production:
- `BAILEYS_WORKER_URL` (HTTPS URL worker)
- `BAILEYS_API_KEY` (sama dengan VPS)
- `BAILEYS_WEBHOOK_SECRET` (sama dengan VPS)
