AJRASTORE - FIX app/pembayaran/page.tsx

Perbaikan:
- Mengembalikan file ke sintaks TSX valid (menghapus literal "\\n" yang merusak parser).
- Mengganti any pada botData dengan tipe BotData.
- Memindahkan pembacaan sessionStorage dan pembuatan QRIS ke callback timer di dalam effect agar tidak memicu rule react-hooks/set-state-in-effect.

Cara memasang:
1. Ekstrak ZIP di root project kingdom-order.
2. Pilih Replace file jika diminta.
3. Jalankan:
   npm.cmd run lint
   npm.cmd run build

Hanya file app/pembayaran/page.tsx yang diganti. File lain dan konfigurasi environment tidak disentuh.
