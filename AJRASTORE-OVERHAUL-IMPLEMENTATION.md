# AJRASTORE Overhaul — Implementasi pada source

## Yang sudah diubah
- Banner homepage sekarang hanya menampilkan gambar; teks, overlay, tautan/tombol dan panah di dalam banner dihilangkan. Navigasi slide menggunakan titik indikator.
- Bagian community di homepage diganti menjadi penjualan akun Lords Mobile dan CTA stok menuju `/account`.
- Marketplace akun baru: `/account`, `/account/sold`, dan `/account/[id]`.
- Filter harga, Max Kingdom, Born Kingdom, sorting terbaru/termurah/termahal, hitungan listing, thumbnail gambar pertama, galeri foto, lightbox, dan CTA WhatsApp admin `085885385659`.
- Panel admin baru: `/calonpengusahasuksessebelum20tahun/accounts` untuk upload listing (hingga 12 foto), tandai sold, hapus listing, dan upload gambar sold.
- Registrasi member baru memakai nama, WhatsApp, email opsional, dan password tanpa OTP. Member baru dapat login dengan password. Akun lama tidak dihapus/diubah; login OTP tetap tersedia khusus untuk kompatibilitas akun lama.
- Disclaimer IGG ditambahkan tepat di atas footer.
- WhatsApp outbound aplikasi dipindahkan ke antrean `public.whatsapp_message_outbox`; Baileys worker VPS mengambil antrean itu. Pengiriman OTP login, pesan dari webhook, dan pesan manual admin kini menggunakan antrean yang sama. Antrean pesan mencoba ulang hingga lima kali dengan jeda bertahap; panel menampilkan status dan memungkinkan retry manual untuk pesan gagal.
- Panel WhatsApp admin mendapat form kirim pesan manual ke nomor pelanggan.
- Endpoint cron untuk menghapus listing `available` yang berumur lebih dari 7 hari ditambahkan, dengan jadwal Vercel harian.

## Database wajib
Jalankan `supabase/012_account_marketplace_and_message_queue.sql` pada Supabase project yang dipakai AJRASTORE sebelum memakai fitur Account dan antrean pesan baru. SQL ini bersifat additive dan tidak menghapus data member/order lama. Pastikan schema `public` tersedia melalui Data API.

## Worker wajib diperbarui
Deploy `whatsapp-worker` terbaru ke VPS, restart proses PM2, dan pastikan worker memiliki akses service-role Supabase yang sama. Worker mengambil pesan, status sesi, QR, dan perintah koneksi dari Supabase; tidak ada HTTP worker publik, `BAILEYS_API_KEY`, atau `BAILEYS_WORKER_URL` lagi.

## Environment tambahan
- Vercel: set `CRON_SECRET` agar scheduled cleanup endpoint hanya dapat dipanggil oleh Vercel Cron.
- VPS worker memerlukan `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `BAILEYS_WEBHOOK_URL`, `BAILEYS_WEBHOOK_SECRET`, dan direktori sesi persisten. Vercel membaca status/QR serta mengirim perintah melalui tabel Supabase; tidak perlu URL worker atau API key worker.
- `SUPABASE_SERVICE_ROLE_KEY` hanya server-side/VPS, jangan pernah diberi prefix `NEXT_PUBLIC_`. `BAILEYS_WEBHOOK_SECRET` tetap dibutuhkan untuk memvalidasi pesan masuk dari worker; ini bukan API key endpoint pengiriman.

## Batas verifikasi
- ZIP tidak berisi kredensial Supabase produksi atau akses deployment/VPS, sehingga migrasi DB, upload Storage, pengiriman pesan WhatsApp nyata, QR session, dan cron tidak dapat dijalankan dari lingkungan ini.
- `npm ci` tidak selesai dalam batas waktu lingkungan. Karena dependency/type packages tidak terpasang lengkap, `next build`/ESLint tidak dapat dinyatakan lulus.
- Worker JavaScript syntax check dijalankan setelah perubahan.
- Sebelum produksi: jalankan migrasi SQL, deploy worker, set `CRON_SECRET`, install dependency, jalankan `npm run build`, dan uji register/login, upload listing, filter, sold gallery, dan kirim pesan pada nomor uji.
