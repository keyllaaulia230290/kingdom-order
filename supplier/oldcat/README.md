# OldCat Worker

Worker Node.js terpisah untuk meneruskan pesanan RSS SLOW melalui browser Playwright + Chromium. Worker mengambil order berbayar yang sudah ditetapkan ke OldCat dan voucher dengan kode paket yang sama dari schema `rss`, menyimpan Order Code OldCat, memperbarui status voucher, dan menulis log ke database Admin Panel.

Worker tidak memerlukan aplikasi Next.js berjalan dan tidak memakai login, API key, atau token OldCat. Worker hanya memerlukan koneksi service-role ke Supabase Kingdom Order.

## Persiapan database

Pastikan migration lama `supabase/013_oldcat_browser_supplier.sql` sudah dijalankan, lalu jalankan migration baru `supabase/014_rss_fast_slow_winkyshop.sql` pada project Supabase utama. Migration baru menambah layanan RSS SLOW/FAST, supplier maintenance, voucher WinkyShop, pembatasan Kingdom, dan fungsi claim worker. Data pesanan lama tetap disimpan dengan supplier aslinya.

RSS SLOW selalu memakai OldCat. RSS FAST selalu memakai WinkyShop. Worker OldCat hanya mengambil pesanan RSS SLOW berstatus paid dan queued. Supplier maintenance atau stok voucher tidak mengalihkan pesanan ke supplier lain.

## Persyaratan

- Ubuntu VPS 22.04 atau yang lebih baru.
- Node.js 20 atau lebih baru dan npm.
- Koneksi internet ke Supabase dan `https://oldcat.tech`.
- Database Supabase Kingdom Order yang sudah menjalankan migration di atas.

## Instalasi di Ubuntu

Salin hanya folder `supplier/oldcat` ke VPS, misalnya ke `/opt/kingdom-order-oldcat`, lalu jalankan:

```bash
cd /opt/kingdom-order-oldcat
npm install
npx playwright install --with-deps chromium
cp .env.example .env
nano .env
```

Isi `.env`:

```dotenv
SUPABASE_URL=https://project-anda.supabase.co
SUPABASE_SERVICE_ROLE_KEY=service-role-key-project-anda
OLDCAT_POLL_MS=5000
OLDCAT_HEADLESS=true
```

Gunakan URL dan service-role key dari project Supabase yang sama dengan aplikasi utama. Jangan commit atau membagikan `.env`. Tidak ada konfigurasi credential OldCat.

## Menjalankan worker

Jalankan di foreground untuk pertama kali:

```bash
npm start
```

Worker menolak start bila heartbeat menunjukkan worker lain masih aktif. Worker memproses maksimal satu pesanan pada satu waktu. Setiap pesanan membuka sesi Chromium baru. Saat tidak ada order yang cocok, worker tetap hidup dan mengecek lagi setiap `OLDCAT_POLL_MS`.

Untuk berjalan di background tanpa dependensi tambahan:

```bash
nohup npm start >> logs/worker.log 2>&1 &
echo $! > logs/worker.pid
```

Lihat log lokal:

```bash
tail -f logs/worker.log
```

Log aktivitas juga disimpan di tabel `rss.oldcat_worker_logs` dan tampil di Admin Panel pada **RSS Suppliers → Worker Logs**. Status worker diperbarui melalui heartbeat database setiap 15 detik.

## Menghentikan dan menjalankan ulang

Kirim SIGTERM agar worker menutup Chromium (bila sedang berjalan) dan memperbarui statusnya:

```bash
kill -TERM "$(cat logs/worker.pid)"
```

Kemudian jalankan ulang dengan perintah background di atas. Untuk memulai di foreground, gunakan `npm start`.

Worker dapat dikelola dengan PM2:

```bash
npm install -g pm2
pm2 start src/index.js --name kingdom-oldcat --cwd /opt/kingdom-order-oldcat
pm2 save
pm2 status
pm2 logs kingdom-oldcat
pm2 restart kingdom-oldcat
```

## Alur pesanan dan pengamanan pengiriman

1. Worker hanya mengambil pesanan RSS SLOW yang sudah `paid`, berstatus `queued`, dan ditetapkan ke OldCat.
2. Fungsi database mengunci order dan satu voucher `unused` dengan `product_code` yang sama. Voucher yang sedang direservasi tidak dapat diberikan ke order lain.
3. Worker membuka `https://oldcat.tech`, memilih **I Have a Voucher**, memasukkan kode ke placeholder `LM-XXXX-XXXX`, lalu menekan **Validate**.
4. Worker memastikan bagian voucher menyebut paket yang sama dengan order. Setelah itu, worker memasukkan satu string game info ke kolom placeholder `example: [ABC]PlayerName K:850 X:271 Y:395`, menekan **Identify**, lalu mencocokkan hasil kingdom, koordinat, nama, dan guild.
5. Sebelum **PLACE ORDER**, worker menyimpan tanda bahwa pengiriman dimulai. Worker hanya menyimpan Order Code dan mengubah voucher ke `Used` setelah heading **Order Placed!** dan kode terbaca.
6. Jika hasil Place Order tidak jelas, worker mengarahkan order ke pemeriksaan manual dan tidak mencoba klik ulang otomatis. Jika error terjadi sebelum Place Order dimulai, reservasi voucher dilepas untuk retry terbatas. Setelah tiga kegagalan sebelum submit, order masuk Manual Review. Error satu order tidak menghentikan worker.

Worker memakai ID DOM OldCat `#submit-btn` untuk tombol pengiriman. Halaman saat ini memberi tombol itu teks `⚔ Place Order` setelah voucher berhasil divalidasi; sebelumnya tombol menampilkan `⚔ Enter Voucher to Continue` dan disabled. Worker memeriksa label, status disabled, dan status layanan OldCat sebelum menekan tombol. Setelah submit, worker menunggu sedikitnya lima detik, lalu menunggu modal `#success-overlay` menampilkan judul `Order Placed!` dan bagian `ORDER CODE` yang valid. Worker tidak membaca teks dari container halaman lain seperti `#pay-success` atau statistik header.

Saat error, worker menyimpan screenshot dan HTML terakhir ke `logs/oldcat-error-<waktu>-<order>.png` serta `.html`. File dapat memuat kode voucher dan informasi target game dari halaman. Folder `logs/` tidak ikut Git.

## Troubleshooting Chromium

- Jika pesan menyebut executable/browser belum terpasang, jalankan `npx playwright install --with-deps chromium` dari folder worker.
- Jika dependency sistem Linux kurang, ulangi perintah di atas dengan user yang memiliki akses instalasi paket, atau jalankan `sudo npx playwright install-deps chromium` lalu `npx playwright install chromium`.
- Pastikan Node.js memenuhi versi minimum dan `npm install` selesai tanpa error.
- Pastikan `.env` berisi URL dan service-role key Supabase yang benar. Error database dan aktivitas worker dapat diperiksa di Admin Panel.
- Jika log menampilkan `worker lain masih online`, hentikan proses worker lama. Setelah proses lama benar-benar berhenti dan heartbeat kedaluwarsa, jalankan lagi.
- Jika pesanan masuk manual review setelah Place Order dimulai, cek OldCat menggunakan data pelanggan sebelum melakukan tindakan manual. Worker sengaja tidak mengulang pesanan yang hasilnya ambigu.
