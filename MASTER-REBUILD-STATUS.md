# AJRASTORE Master Rebuild — implementation and verification status

## Baseline
Based on the latest uploaded `AJRASTORE-LATEST.zip`. Existing Order Key, Pasang Bot, Cek Masa Aktif, payment routes, Supabase client, and admin pages are retained. Existing font declarations are retained; no font family replacement was made.

## Implemented in this source
- Homepage landing/catalog: sticky header, banner slider controls and autoplay, admin-managed promotion popup, popular products, category catalog, product detail routes, owner/community sections and footer.
- Product catalog seed data for RSS, Gems, Bot, Full Prison and GB Kills.
- Separate checkout route for RSS Manual, Bot Help, Full Prison Attack Manual and GB Kills Attack Sendiri.
- Server-side amount calculation, target/Kingdom validation, promo validation, customer email optional field, required WhatsApp format, multi-target RSS (up to 20), and clan screenshot upload.
- RSS Manual operating-hour validation (05:30–22:00 WIB) and Kingdom cap 1990.
- Bot Help package pricing and Kingdom restrictions; Full Prison head count; GB Kills minimum and 100M increment pricing.
- Server-side BuatQris creation and status polling using the existing action names and API host already present in the legacy source. No undocumented webhook payload or signature format was invented.
- Durable WhatsApp notification outbox and Meta WhatsApp Cloud API sender for paid confirmations and work-status changes. Notifications are idempotent by order/event key; failed/pending notifications can be retried from the Manual Orders admin page.
- Admin pages for all orders (filter produk, status pembayaran, status pengerjaan, tanggal), manual order statuses, product catalog (create/edit/activate/deactivate/delete), homepage banners/popups and media uploads.
- Additive Supabase migration for catalog, banners, promotions, media, manual orders, promo codes, status history, notification outbox, Storage buckets and promo-use accounting trigger.
- Initial Cloudflare OpenNext configuration templates and deployment guide.
- RSS Manual opening-terms modal, optional customer email, and 20-target UI cap.

## Important setup still required before production
1. Apply `supabase/migrations/202611280001_master_rebuild.sql` to the correct Supabase project after taking a database backup.
2. Configure the new `AJRA_ADMIN_API_TOKEN` and `SUPABASE_SERVICE_ROLE_KEY` server-side. The service-role key must never be exposed to the browser.
3. Configure Meta WhatsApp Cloud API values (`WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_GRAPH_API_VERSION`) and verify the Meta app/phone number. For messages outside the customer-service window, use an approved WhatsApp template; the current sender uses text messages and Meta may reject them outside the allowed window.
4. The BuatQris source supplied here has no official webhook contract. Manual orders use server-side status polling with the existing `api_check_status` action. A real webhook and signature verification cannot safely be implemented until the provider supplies its official contract.
5. Install the Cloudflare adapter and Wrangler as described in `CLOUDFLARE-DEPLOYMENT.md`, then set Worker secrets, Worker name and domain in the Cloudflare account.
6. Existing `product_catalog` and homepage data become live after migration. Media uploads use Supabase Storage. Use Media Manager URLs when setting product/banner/popup artwork; global logo/favicon/background replacement is not yet wired to a configurable site-wide asset slot.
7. Promo codes are not pre-created. Add codes only after the owner confirms discount rules and limits.

## Verification actually performed
- ZIP structure and required source files inspected.
- TypeScript/TSX transpilation syntax pass: 37 source files, zero syntax diagnostics.
- `npm ci --ignore-scripts --no-audit --no-fund` timed out in the execution environment. Therefore a full `npm run build`, ESLint, browser test, real QRIS test, Supabase migration execution, WhatsApp delivery test and Cloudflare preview/deploy were **not verified**.

This ZIP is an integrated implementation candidate, not a claim of production certification. Keep the old source and database backup until staging tests pass.
