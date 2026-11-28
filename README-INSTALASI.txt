AJRASTORE — SATU PAKET SUPABASE + WHATSAPP BAILEYS
=================================================

Paket ini disiapkan dari source project AJRASTORE-CLEANUP.zip yang tersedia di percakapan.

ISI:
- supabase/AJRASTORE-COMPLETE-APP-MIGRATION.sql
  Satu migration SQL untuk tabel marketplace yang dipakai source saat ini, riwayat status,
  antrean WhatsApp, index, trigger updated_at, dan Storage buckets.
- patch/lib/whatsapp.ts
  Pengganti integrasi Meta Cloud API. Website sekarang hanya memasukkan pesan ke outbox.
- whatsapp-worker/
  Worker Baileys yang scan QR di terminal VPS, membaca antrean Supabase, mengirim pesan,
  lalu memperbarui status sent/failed.

LANGKAH 1 — SQL (sekali saja)
1. Buka Supabase Dashboard > SQL Editor.
2. Buka file supabase/AJRASTORE-COMPLETE-APP-MIGRATION.sql.
3. Copy seluruh isi dan Run.
4. Pastikan hasil terakhir menyatakan migration completed.

SQL ini TIDAK menjalankan DROP TABLE, TRUNCATE, atau menghapus data lama.
Tabel legacy bot_orders, bot_customers, bot_accounts, bot_order_keys, dan keys tidak diubah.
Tabel marketplace dibuat dengan CREATE TABLE IF NOT EXISTS. Jika tabel-tabel itu sudah
ada dengan struktur berbeda, SQL tidak menimpa struktur yang ada; struktur harus dicocokkan.

LANGKAH 2 — PATCH WEBSITE (sekali saja)
Ganti file project:
  lib/whatsapp.ts
Dengan file:
  patch/lib/whatsapp.ts
Commit dan deploy ulang website setelah patch ini. Tanpa patch ini, source lama masih
mencoba mengirim lewat Meta WhatsApp Cloud API, bukan memasukkan pesan untuk Baileys.

LANGKAH 3 — JALANKAN BAILEYS DI VPS UBUNTU
Salin folder whatsapp-worker ke VPS, lalu:
  cd whatsapp-worker
  npm install
  cp .env.example .env
  nano .env

Isi:
  SUPABASE_URL=https://PROJECT-REF.supabase.co
  SUPABASE_SERVICE_ROLE_KEY=SERVICE_ROLE_KEY_PROJECT_YANG_SAMA
  POLL_INTERVAL_MS=4000
  BATCH_SIZE=10

Gunakan URL dan service_role key dari Supabase project yang sama dengan website.
JANGAN masukkan service_role key ke source frontend, GitHub, atau NEXT_PUBLIC variable.

Jalankan pertama kali:
  npm start

Scan QR dari WhatsApp utama: Perangkat tertaut > Tautkan perangkat.
Setelah muncul "WhatsApp AJRASTORE tersambung", hentikan dengan Ctrl+C.
Jalankan permanen menggunakan PM2:
  npm install -g pm2
  pm2 start npm --name ajrastore-whatsapp -- start
  pm2 save
  pm2 startup
Ikuti command tambahan yang dicetak oleh pm2 startup.

PENTING:
- Folder whatsapp-worker/auth_info berisi sesi login WhatsApp. Jangan hapus saat worker
  berjalan, jangan upload ke GitHub, dan batasi akses VPS. Backup secara privat.
- Gunakan satu instance worker aktif untuk satu nomor WhatsApp. Jangan jalankan dua PM2
  worker dengan sesi yang sama.
- Baileys adalah integrasi tidak resmi berbasis WhatsApp Web; WhatsApp dapat mengubah
  protokol atau membatasi akun. Gunakan nomor bisnis yang memang kamu kelola dan kirim
  notifikasi yang diharapkan pelanggan, bukan spam.
- Worker memproses pesan yang dibuat oleh fungsi queueWhatsAppNotification. Pesan yang
  sudah ada sebelum migration tidak otomatis masuk antrean.
- Untuk pesan pembayaran, website tetap harus memanggil endpoint pemeriksaan pembayaran
  dan fungsi queue sesuai alur aplikasi.

ENV WEBSITE YANG TETAP DIPERLUKAN:
  NEXT_PUBLIC_SUPABASE_URL
  NEXT_PUBLIC_SUPABASE_ANON_KEY
  SUPABASE_SERVICE_ROLE_KEY
  AJRA_ADMIN_API_TOKEN
  BQ_ACCOUNT_ID
  BQ_SECRET_TOKEN

AJRA_ADMIN_API_TOKEN adalah password login admin. Pertahankan nilainya di environment
server website; jangan dibagikan atau dimasukkan ke worker WhatsApp.

VERIFIKASI:
1. Di VPS, cek `pm2 logs ajrastore-whatsapp`.
2. Pastikan status WhatsApp tersambung.
3. Buat satu order uji dengan data/nomor yang kamu kuasai.
4. Pastikan row baru masuk ke public.whatsapp_notification_outbox.
5. Pastikan status berubah pending -> sending -> sent.

BATASAN AUDIT SOURCE:
Source yang diberikan mengandalkan tabel legacy bot_* dan keys yang sudah ada. Paket ini
mempertahankan tabel-tabel tersebut, karena source ZIP tidak memuat definisi kolom penuh
atau schema dump database aktual. SQL memberi tahu bila tabel legacy tidak ditemukan,
tetapi tidak mengarang atau mengubah struktur dan datanya.
