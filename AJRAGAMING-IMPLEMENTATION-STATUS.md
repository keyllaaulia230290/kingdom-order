# AJRAGAMING implementation status

Tanggal: 7 Desember 2026

## Selesai pada source code dalam paket ini

### Login member WhatsApp OTP
- Login dan registrasi member menggunakan nomor WhatsApp; nama wajib saat registrasi, email tidak diperlukan.
- OTP dibuat server-side, disimpan dalam bentuk hash, berlaku 5 menit, maksimal 5 percobaan, dan cooldown kirim ulang 60 detik.
- Pengiriman OTP memakai pesan teks melalui sesi WhatsApp Cloud API yang dipasangkan dengan QR.
- Setelah OTP valid, server membuat/memperbarui Supabase Auth session agar API member dan checkout yang sudah memakai `auth.getUser()` tetap kompatibel.

### Bot Bank/Farm dan member
- Member overview mencari customer lama berdasarkan nomor WhatsApp yang dinormalisasi.
- Semua akun Bot Bank/Farm yang cocok ditampilkan dengan nickname, IGG ID, paket, tanggal aktif/expired, dan status.
- Tombol Perpanjang membuka WhatsApp support dengan detail bot dan nomor member yang sudah diisi.
- Tidak mengubah atau menghapus data legacy bot.

### Konten dan aset website di Admin
- Admin → Pengaturan dapat mengubah logo, favicon, deskripsi, headline, subheadline, foto owner, foto CS, teks footer, Instagram, TikTok, dan nomor WhatsApp support.
- Media Library mendukung upload gambar JPG/PNG/WEBP/GIF maksimal 10 MB ke Supabase Storage bucket `ajra-media`.
- Admin dapat menambah/menghapus banner homepage dan popup promosi.
- Header, footer, homepage, dan CS di halaman RSS menggunakan nilai publik yang diambil dari pengaturan.

### Redesign visual
- Menambahkan sistem visual biru terpusat, surface/card, border, form controls, tombol, status, focus ring, dan reduced-motion.
- Penyesuaian responsif pada member portal, navigasi mobile, RSS checkout, giveaway, dan panel layanan lama.

### Tetap dipertahankan dari pass sebelumnya
- WhatsApp Cloud API QR untuk notifikasi, OTP, dan RSS Auto Order; worker mengirim antrean melalui Meta WhatsApp Cloud API.
- Supplier JualanRSS REST API worker.
- Bot War checkout/trial, Bot Help, Full Prison 30 Hero, GB Kills, JraPay, dan promo sesuai implementasi pass sebelumnya.

## Aktivasi yang perlu dilakukan pemilik proyek

- Jalankan `supabase/migrations/202612070004_member_otp_content_and_bot_link.sql` setelah migrasi 001–003.
- Isi `MEMBER_OTP_SECRET` dengan random secret unik minimal 32 karakter.
- Pasang WhatsApp Cloud API pada VPS, isi variabel `WhatsApp Cloud API_*`, dan pindai QR dari Admin → WhatsApp Auto Order.
- Pastikan WhatsApp Cloud API webhook dapat mengakses website dan secret header sama dengan `WhatsApp Cloud API_WEBHOOK_SECRET`.
- Pastikan nomor pada `public.bot_customers.phone` sesuai nomor WhatsApp pelanggan agar bot terhubung otomatis.

## Pengujian dan batasan

- 125 file TS/TSX berhasil diparse oleh TypeScript transpile API tanpa diagnostic sintaks pada pass ini.
- `node --check` berhasil untuk kedua worker JavaScript.
- Build Next.js/lint penuh belum terverifikasi karena instalasi dependensi sebelumnya timeout dan `node_modules` tidak lengkap.
- Pengujian integrasi live WhatsApp Cloud API QR, BuatQRIS, Supabase produksi, dan JualanRSS belum dijalankan. QR pairing harus diuji di staging.
- Migration belum dijalankan pada database produksi.
- Pengiriman OTP memerlukan sesi WhatsApp Cloud API aktif; Meta webhook dan pengiriman pesan belum diuji pada akun WhatsApp live.
