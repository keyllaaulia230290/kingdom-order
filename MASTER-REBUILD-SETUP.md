# AJRASTORE Master Rebuild — implementation notes

## Baseline
This project was rebuilt additively from `AJRASTORE-LATEST.zip`. Existing routes and the existing Geist / Rajdhani / Oxanium font setup were not intentionally replaced. Existing QRIS endpoints used by Order Key and Pasang Bot remain unchanged.

## New environment variables
Keep the existing production values for Supabase and BuatQris. The manual checkout and admin APIs also require `SUPABASE_SERVICE_ROLE_KEY` (already referenced by the legacy redeem route) and a new `AJRA_ADMIN_API_TOKEN`.

Example variable names are in `.env.example`. Do not commit actual credentials. Configure the new token in the deployment environment and use the same value in the admin token prompt for the new management pages.

## Database migration
Apply `supabase/migrations/202611280001_master_rebuild.sql` to the existing Supabase project. This migration is additive; it does not drop or reset existing tables. It creates product catalog, banners, promotions, media metadata, manual orders, promo codes, status history, and Storage buckets.

## New routes and admin pages
- `/produk/[slug]`: product detail
- `/checkout/[slug]`: product-specific manual checkout
- `/calonpengusahasuksessebelum20tahun/all-orders`: combined legacy and manual order view
- `/calonpengusahasuksessebelum20tahun/manual-orders`: manual order work status
- `/calonpengusahasuksessebelum20tahun/products`: catalog management
- `/calonpengusahasuksessebelum20tahun/media`: media upload and delete
- `/calonpengusahasuksessebelum20tahun/homepage-content`: banner and promotion management

## Known integration limits
The uploaded source has no WhatsApp sending integration for this website. Therefore the new order workflow does not automatically send WhatsApp messages to customers or admin; the admin order screen provides a WhatsApp deep link for manual follow-up. Automatic WhatsApp delivery requires a separately configured WhatsApp provider/service and is not silently fabricated here.

The uploaded source has no documented BuatQris webhook contract. New manual checkout verifies payment by calling the existing provider status action from the server when the customer requests a status check. A true provider webhook should only be added after the official webhook contract and signature verification are supplied.

Promo codes are validated server-side against `promo_codes`. No promo is pre-created because no promo code rules/discount values were specified in the source project. Add valid promo records through a controlled admin workflow or SQL after confirming discount rules.

## Deployment note
This source is a Next.js App Router project. Cloudflare deployment requires the project's Cloudflare OpenNext/Workers adapter and deployment-specific bindings. The uploaded source did not contain those files/configuration, so no Cloudflare adapter config has been guessed or added. Configure deployment using the current Cloudflare Next.js/OpenNext instructions before production deployment.

## Verification
A full `npm run build` could not be completed in this environment because dependency installation (`npm ci`) timed out and the extracted `node_modules` directory was incomplete. A TypeScript transpilation syntax pass completed for all TS/TSX source files with zero syntax diagnostics. This is not a substitute for a full Next.js build or end-to-end payment tests.

## WhatsApp Cloud API

Notifikasi pesanan menggunakan Meta WhatsApp Cloud API melalui `lib/whatsapp.ts`. Tambahkan `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_GRAPH_API_VERSION`, dan `AJRA_ADMIN_WHATSAPP` ke environment server. Nomor admin default di `.env.example` adalah nomor yang diberikan pemilik. Pastikan nomor bisnis, token, izin aplikasi, dan template/aturan jendela pesan Meta sudah benar.

Notifikasi pembayaran dan perubahan status disimpan di `whatsapp_notification_outbox` dengan unique key per event agar polling atau perubahan status berulang tidak mengirim pesan ganda. Jika WhatsApp belum dikonfigurasi atau pengiriman gagal, event tetap dapat dicoba ulang dari tombol **ULANGI NOTIFIKASI WA** pada halaman Pesanan Manual.

## Cloudflare

Lihat `CLOUDFLARE-DEPLOYMENT.md`, `open-next.config.ts`, dan `wrangler.jsonc`. Adapter `@opennextjs/cloudflare` serta Wrangler harus dipasang di project sebelum menjalankan build/deploy Cloudflare.

## WhatsApp message window
The current sender sends WhatsApp Cloud API text messages. Meta may require an approved message template when contacting a user outside the customer-service window. Create/approve the matching template in Meta Business Manager and adapt the sender to template payloads if outbound notifications need to be initiated outside that window. The notification outbox prevents duplicate event creation and provides a retry action for failed/pending delivery.
