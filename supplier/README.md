# Supplier workers

Folder `supplier/` menyimpan aplikasi worker supplier yang dapat dipindahkan dan dijalankan di server terpisah. Worker membaca dan memperbarui database Kingdom Order; proses Next.js tidak perlu berjalan di VPS worker.

## Folder

- `oldcat/` — worker Playwright + Chromium yang membaca order dan voucher dari schema Supabase `rss`, lalu menyimpan hasil serta log ke database yang sama.
- `supplier-worker/` di root project — worker pemantau status API JualanRSS yang sudah ada; bukan bagian dari OldCat.

## Menambahkan supplier berikutnya

1. Buat folder mandiri di `supplier/<nama-supplier>/` dengan `package.json`, `src/`, `.env.example`, `.gitignore`, dan README yang menjelaskan dependensi serta perintah VPS.
2. Pakai tabel dan status order yang sudah ada di `rss.orders`. Tambahkan migration additive untuk pengaturan supplier, data spesifik supplier, penguncian order, dan log bila diperlukan.
3. Pastikan order menyimpan nama supplier saat checkout. Jangan mengubah supplier pada order yang sudah berjalan.
4. Buat claim database yang atomik agar satu order atau stok supplier tidak dipakai bersamaan. Jika ada tindakan eksternal dengan hasil yang tidak jelas, tandai manual review dan jangan kirim ulang otomatis.
5. Batasi akses perubahan dari aplikasi utama melalui API admin yang memakai sesi admin. Worker VPS terhubung dengan service-role database key dari `.env` lokal.
6. Uji migration, routing pesanan baru, kondisi supplier nonaktif, dan error worker tanpa mengubah alur pembayaran atau supplier yang sudah ada.
