# Migrasi QRIS AJRASTORE ke KiPay

## Cakupan
Semua QRIS baru: Order Key, pembelian paket Bot Bank/Farm, checkout RSS, checkout manual produk, dan deposit JraPay. Pembayaran JraPay dari saldo internal tetap seperti sebelumnya.

## Environment server
Tambahkan di environment production (server-side only):

- `KIPAY_BASE_URL=https://api.kipay.biz.id`
- `KIPAY_API_KEY=<API key project KiPay>`
- `KIPAY_WEBHOOK_SECRET=<webhook secret project KiPay>`

Jangan gunakan prefix `NEXT_PUBLIC_` untuk credential. Jangan commit credential ke GitHub.

## Webhook KiPay
Atur Webhook URL project KiPay ke:

`https://DOMAIN-PROJECT-KAMU/api/webhooks/kipay`

Gunakan domain production yang benar-benar dipakai AJRASTORE. Webhook diverifikasi memakai `X-Webhook-Timestamp`, `X-Webhook-Delivery`, `X-Webhook-Signature` dan secret project. Setelah signature valid, backend membaca ulang transaksi melalui API KiPay sebelum memperbarui status atau saldo.

## Database
Jalankan file `supabase/migrations/202612160001_kipay_qris_migration.sql` pada Supabase SQL Editor sebelum deploy. File ini hanya menambahkan kolom `payment_provider_total` untuk manual orders; tidak menghapus data lama.

## Cutover
1. Uji menggunakan project KiPay sandbox.
2. Uji pembuatan QR, pembayaran sandbox, status, webhook dan nominal yang mencakup unique code.
3. Set environment production dan webhook production.
4. Deploy aplikasi.
5. Pastikan pembayaran baru tampil di dashboard KiPay dan order berubah menjadi paid hanya setelah verifikasi backend.
6. Jangan hapus credential BuatQRIS dulu: endpoint pemeriksaan lama masih menggunakannya untuk invoice BuatQRIS yang dibuat sebelum cutover. Hapus setelah semua invoice lama expired/selesai dan tidak ada lagi webhook lama yang perlu diproses.

## Catatan kontrak
Implementasi ini memakai KiPay Direct API v1 (`POST /api/pay/{apiKey}/transactions`, `GET .../transactions/{trxId}`, `GET .../qr.png`) dan webhook HMAC-SHA256 sesuai dokumentasi KiPay. API key hanya dipakai server-side. Untuk integrasi baru, KiPay juga menyediakan SNAP API; migrasi ini belum memakai SNAP.
