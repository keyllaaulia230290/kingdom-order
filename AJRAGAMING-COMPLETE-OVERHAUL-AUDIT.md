# AJRAGAMING — Complete System Overhaul Audit & Change Log

Tanggal pengerjaan: 15 Desember 2026  
Basis: `AJRASTORE-UPDATE.zip` yang diunggah pada percakapan ini.

## 1. Peta project yang ditemukan

- Framework: Next.js 16.4.6, React 19.1.0, TypeScript 5, Tailwind CSS 4.
- Backend: Next.js Route Handlers.
- Database/auth/storage: Supabase JS + Supabase SSR.
- Integrasi pembayaran: BuatQRIS.
- Supplier: JualanRSS REST API.
- WhatsApp: Baileys 6.7.24 pada worker Node.js terpisah.
- Admin routes: `app/calonpengusahasuksessebelum20tahun`.
- API routes: 47.
- Page routes: 41.
- File TS/TSX di `app` dan `lib`: 121.
- SQL/migration berada di `supabase/` dan `migration.sql`.

Alur inti yang terbaca dari source:

1. Halaman pelanggan → API produk/quote/checkout → BuatQRIS → webhook/status pembayaran.
2. Member → Supabase Auth → OTP WhatsApp → portal member, deposit/JraPay, order dan riwayat.
3. Admin → API admin → Supabase → pengelolaan order, katalog, konten, media, giveaway dan percakapan.
4. Baileys Worker → webhook `/api/webhooks/whatsapp` → pencatatan event dan state percakapan → alur order RSS / handoff admin.
5. Outbox Supabase → Baileys Worker → pesan WhatsApp keluar.
6. Worker supplier → JualanRSS → status pemrosesan order.

## 2. Perubahan yang sudah diterapkan pada salinan project

### WhatsApp admin dan integrasi

- Mengganti label provider yang masih tertulis WAHA menjadi Baileys pada halaman Admin WhatsApp dan komentar antrean notifikasi.
- Merapikan panel koneksi dengan indikator status, status code, nomor sesi jika tersedia, QR pairing, refresh manual, refresh status otomatis, pesan error/sukses, dan tabel percakapan.
- Menonaktifkan tombol sambungkan ketika status worker sudah `WORKING` agar klik berulang tidak memicu pairing yang tidak perlu.
- Memperbaiki kontrak QR: worker mengembalikan QR sebagai Data URL string; API admin kini meneruskan string tersebut dan halaman menampilkannya sebagai gambar. Sebelumnya UI mengharapkan objek `{data,mimetype}`, sehingga QR berpotensi tidak pernah tampil.
- Menggunakan ikon SVG dari `lucide-react` untuk panel WhatsApp; tidak menambahkan emoji.
- Menolak LID yang tidak dapat dipetakan menjadi nomor secara aman pada webhook (HTTP 422). Sistem tidak boleh mengubah angka LID menjadi nomor telepon rekaan.
- Menambahkan retry startup worker setelah kegagalan inisialisasi.
- Mencegah polling antrean worker berjalan overlap ketika satu siklus belum selesai.
- Membatasi body endpoint `/send` sampai 64 KiB.

### Data dan keselamatan produksi

- Tidak menjalankan migration SQL.
- Tidak mengubah database produksi.
- Tidak menghapus atau mereset sesi WhatsApp.
- Tidak mengubah konfigurasi VPS, DNS, Caddy, PM2, Vercel, maupun Supabase.
- Tidak menambahkan atau mengarang kredensial.

## 3. Temuan yang perlu ditangani pada pass berikutnya

- Sejumlah halaman admin lama masih memakai `alert()` untuk feedback dan validasi. Contoh terdeteksi di halaman order key, bot account, order, customer, dan history order key. Ini perlu dimigrasikan bertahap ke dialog/toast bersama agar tidak merusak alur CRUD.
- Source masih memiliki stylesheet global yang sangat besar dan beberapa gaya visual historis. Redesign menyeluruh seluruh 41 halaman memerlukan audit per route dan pengujian visual, bukan penggantian CSS global secara membabi buta.
- Inbound LID tanpa `remoteJidAlt`/nomor alternatif tetap tidak dapat diproses sebagai pelanggan karena identitas nomor tidak tersedia. Perlu verifikasi dukungan pemetaan LID dari versi Baileys yang benar-benar terpasang pada VPS sebelum mengaktifkan lookup tambahan.
- Worker mengirimkan pesan keluar melalui outbox Supabase. Kesesuaian status/kolom outbox dengan schema database produksi harus diverifikasi terhadap migration yang benar-benar telah dijalankan.
- Flow QRIS, supplier, OTP, JraPay, realtime Supabase, dan transaksi end-to-end membutuhkan kredensial serta environment staging/live. Tidak dapat dibuktikan dari source ZIP saja.

## 4. Hasil verifikasi yang benar-benar dilakukan

- `node --check whatsapp-worker/src/index.js`: LULUS.
- `npm ci --ignore-scripts --no-audit --no-fund`: tidak selesai dalam batas waktu lingkungan ini.
- `npm run lint`: BLOCKED karena paket ESLint tidak terpasang akibat instalasi dependensi tidak selesai.
- `tsc --noEmit`: BLOCKED / tidak valid sebagai verifikasi source karena paket Next.js, Supabase, React typings, Zod, dan `@types/node` tidak tersedia pada `node_modules` yang ada. Error utama berupa module/type declarations yang hilang.
- Build Next.js: BELUM DAPAT DIJALANKAN karena dependensi project tidak terpasang lengkap.
- Browser/responsive tests: BELUM DIJALANKAN.
- Live WhatsApp, Supabase, QRIS, dan supplier tests: BELUM DIJALANKAN.

## 5. Environment yang diperlukan untuk menyelesaikan QA penuh

- Environment variable Vercel sesuai `.env.example`.
- Worker env sesuai `whatsapp-worker/.env.example`.
- Supabase staging project dengan schema/migrations yang sama seperti produksi.
- BuatQRIS sandbox/test credentials jika tersedia.
- JualanRSS test key atau mode pengujian supplier.
- Nomor WhatsApp uji yang dikendalikan pemilik proyek.

Jangan menempelkan secret di chat. Masukkan melalui environment manager atau file `.env` lokal yang tidak dikomit.

## 6. Status akhir pass ini

**Source changes delivered; production-ready status NOT YET VERIFIED.**  
Perubahan yang dilakukan bersifat terukur dan aman untuk project copy. Tidak ada klaim bahwa seluruh fitur sudah lulus pengujian end-to-end. Build dan integrasi live masih terblokir oleh dependensi dan kredensial/environment yang tidak tersedia pada sesi audit ini.
