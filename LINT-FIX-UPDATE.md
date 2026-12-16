# AJRASTORE lint fix update

Perbaikan berdasarkan output ESLint yang dikirim:

1. `app/account/marketplace.tsx` — menghapus pemanggilan `setLoading(true)` secara sinkron di dalam `useEffect`.
2. `app/calonpengusahasuksessebelum20tahun/accounts/page.tsx` — menjadwalkan pemuatan awal setelah effect berjalan dan membersihkan timer saat komponen dilepas.
3. `app/calonpengusahasuksessebelum20tahun/whatsapp/page.tsx` — menjadwalkan refresh awal setelah effect berjalan, membersihkan timer, dan menghapus import `Send` yang tidak dipakai.
4. `app/page.tsx` — mengganti navigasi internal `/account` dari `<a>` menjadi Next.js `<Link>`.

## Status verifikasi

Perubahan kode sudah diterapkan. ESLint/build belum dapat dijalankan di lingkungan pembuatan ZIP karena `npm ci --ignore-scripts --no-audit --no-fund` melewati batas waktu dan `node_modules` tidak tersedia.

Jalankan di komputer lokal:

```powershell
npm.cmd ci
npm.cmd run lint
npm.cmd run build
```

Jangan push/deploy sampai lint dan build selesai tanpa error. Warning yang tersisa belum semuanya dibersihkan.
