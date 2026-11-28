AJRASTORE WINTER EDITION — UI REDESIGN

Perubahan utama:
- Efek salju global melalui app/snowfall.tsx dan app/layout.tsx, sehingga tampil di semua route.
- Menghindari salju ganda pada homepage dengan menghapus layer salju lokal homepage.
- Penyegaran visual checkout: latar biru es lebih cerah, panel glass, header checkout, trust badges, input focus states, ringkasan tagihan, dan tampilan mobile.
- Paket RSS kini berupa kartu pilihan yang responsif, bukan dropdown sempit.
- Pilihan Bot Help diberi gaya kartu terpilih yang lebih jelas.

Fungsi bisnis dan request API checkout tidak sengaja diubah. Font proyek tetap dipertahankan.

Cara menjalankan:
1. Backup folder proyek lokal terlebih dahulu.
2. Ekstrak ZIP ini ke folder proyek dan izinkan Replace files.
3. Jalankan npm.cmd run lint
4. Jalankan npm.cmd run build
5. Jalankan npm.cmd run dev untuk pemeriksaan visual.

Catatan:
- Build dan lint belum dijalankan dalam lingkungan proyek pengguna. Jalankan dua perintah di atas setelah mengganti file.
- Jangan mengunggah atau membagikan .env.local, token admin, atau kredensial Supabase.
