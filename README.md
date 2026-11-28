# AJRASTORE — Master Rebuild

Project Next.js App Router untuk AJRASTORE. Source ini mempertahankan halaman lama dan menambahkan katalog produk, checkout manual terpisah, pengelolaan konten homepage, Product Management, Media Manager, pesanan gabungan, dan notifikasi WhatsApp Cloud API.

## Development

```bash
npm install
npm run dev
```

## Environment
Salin `.env.example` menjadi `.env.local`, lalu isi credential dari project Supabase dan BuatQris yang benar. Jangan pernah mengunggah `.env.local` atau secret ke GitHub.

## Database
Jalankan migration `supabase/migrations/202611280001_master_rebuild.sql` pada project Supabase yang benar setelah backup.

## Deployment Cloudflare
Ikuti `CLOUDFLARE-DEPLOYMENT.md` untuk memasang OpenNext adapter dan Wrangler.

## Status verifikasi
Lihat `MASTER-REBUILD-STATUS.md`. Build penuh dan transaksi real belum dapat diverifikasi dalam lingkungan penyusunan ZIP ini.
