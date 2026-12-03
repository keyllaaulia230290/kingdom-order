# AJRASTORE Revision Patch — 3 December 2026

## Changes included
- Unified BuatQRIS credentials through `lib/buatqris-config.ts`; all QRIS create/check flows accept canonical `BUATQRIS_*` variables and legacy `BQ_*` aliases.
- Dynamic Supplier Case catalogue: active products in `rss.products` are listed automatically; API validates products against Master Produk; database rotation function no longer hardcodes four product codes.
- Supplier Worker recognizes the visible success heading `h3[data-i18n="successTitle"]`, avoiding Playwright strict-mode ambiguity, and records worker heartbeats in `rss.worker_heartbeats`.
- JraPay deposit cashback defaults to 10% and reads `rss.site_settings.deposit_cashback_percent`; confirmation RPC calculates the same configured percentage.
- Adds an additive Supabase migration for Kingdom validation, supplier-key product support, worker heartbeats, audit log table, promo `max_discount` columns, giveaway ticket table/stats RPC, and 10% JraPay cashback.
- Repairs common mojibake strings, footer arrows/copyright, bot-help text contrast, and reduces the floating Live Support widget footprint.
- Giveaway list endpoint now tolerates a missing stats RPC while the migration is being applied.

## Supabase migration
Run exactly once in Supabase SQL Editor against the production project:

`supabase/011_dynamic_supplier_products_and_cashback.sql`

The migration is additive; it does not delete transaction, member, wallet, giveaway, or order records. It updates the Kingdom check constraint to 1–2011 excluding 2000, as currently requested for the RSS order flow.

## Web app environment variables
Keep existing working secrets unchanged. The app accepts either naming convention:
- `BUATQRIS_ACCOUNT_ID` (preferred) or existing `BQ_ACCOUNT_ID`
- `BUATQRIS_SECRET_TOKEN` (preferred) or existing `BQ_SECRET_TOKEN`
- `BUATQRIS_BASE_URL` (optional; defaults to `https://api.buatqris.site`)
- `BUATQRIS_SIGNING_SECRET` (required for webhook signature verification)
- `SUPPLIER_KEY_ENCRYPTION_SECRET` (64 hex characters; MUST remain exactly the same value used to encrypt existing supplier keys and in the VPS worker)
- Existing Supabase URL, anon key, and service-role key.

Do not rotate `SUPPLIER_KEY_ENCRYPTION_SECRET` if encrypted supplier keys already exist. A different value makes existing keys undecryptable.

## Build and Cloudflare deployment
This repository's `package.json` deploy script targets Cloudflare Workers via OpenNext (see `wrangler.jsonc`). From the project root:

```bash
npm install
npm run build
npm run deploy
```

Set the server-side secrets in Cloudflare Worker settings (or with `wrangler secret put NAME`) before deployment. Never place service-role keys or encryption secrets in `NEXT_PUBLIC_*` variables.

## Supplier worker update
Upload the updated `supplier-worker` folder to the VPS, preserving its existing `.env` file. Do not overwrite the live `.env` with `.env.example`. Then:

```bash
cd /root/supplier-worker
npm install
npx playwright install --with-deps chromium
pm restart ajrastore-supplier
pm logs ajrastore-supplier --lines 100
```

If PM2 uses a different process name, use the existing name shown by `pm2 status`. Keep the worker's `SUPPLIER_KEY_ENCRYPTION_SECRET` identical to the web app value.

## Validation notes
- `node --check supplier-worker/src/index.js` passed in the build workspace.
- JSON configuration files parsed successfully.
- Full Next.js build and TypeScript check could not be completed in this workspace because npm dependency installation timed out and the local `node_modules` directory is incomplete (`next` and required type packages are missing). Run the commands above in the project environment before production deployment.
- Live provider QRIS transactions, Supabase production migrations, and JualanRSS redemption were not executed from this workspace. Verify using a small controlled test after deployment; do not retry an order once the supplier Confirm & Redeem step may have completed.
