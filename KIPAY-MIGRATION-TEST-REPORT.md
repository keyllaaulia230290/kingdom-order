# KiPay migration implementation report

## Included changes
- Central KiPay Direct API helper for creating transactions, querying status, validating transaction IDs, mapping status, and verifying signed webhooks.
- Server-side QR image proxy so the KiPay API key is not exposed to browser URLs.
- New QRIS creation for Order Key and Bot Bank/Farm package checkout.
- New QRIS creation and verification for RSS checkout.
- New QRIS creation and verification for manual product orders.
- New QRIS creation for JraPay wallet deposits; wallet crediting remains behind the existing idempotent database RPC.
- WhatsApp RSS checkout now creates QRIS through KiPay.
- New `/api/webhooks/kipay` endpoint validates KiPay HMAC signature, checks the current transaction state server-to-server, verifies the provider amount, and routes confirmation to deposit, manual order, or RSS transaction processing.
- Health endpoint reports KiPay configuration.
- Additive SQL migration adds `payment_provider_total` to `public.manual_orders` for amount verification.
- Existing BuatQRIS webhook and status fallbacks remain for already-issued invoices during the transition period. New QRIS creation no longer uses BuatQRIS.

## Validation performed here
- Node.js TypeScript syntax parsing for all changed `.ts` files: PASS.
- Full ESLint: NOT RUN. Dependency installation (`npm ci`) timed out in this environment.
- Full Next.js production build: NOT RUN for the same reason.
- KiPay sandbox/live transaction, webhook signature, Supabase RPC, WhatsApp notification, and production end-to-end tests: NOT RUN. These require the user's KiPay project credentials and connected services.

## Required before production
1. Set `KIPAY_BASE_URL`, `KIPAY_API_KEY`, and `KIPAY_WEBHOOK_SECRET` in the deployment platform's server environment.
2. Set the KiPay project webhook URL to `https://<production-domain>/api/webhooks/kipay`.
3. Apply `supabase/migrations/202612160001_kipay_qris_migration.sql` in Supabase before deploying.
4. Run `npm ci`, `npm run lint`, and `npm run build` locally.
5. Test with KiPay sandbox before switching the KiPay project to production.
6. Keep old BuatQRIS credentials/webhook active until all previously created invoices have expired or been settled. Do not remove the old webhook route during this transition.

## Important implementation note
This migration uses KiPay Direct API v1. KiPay also documents a SNAP API with request signing; this ZIP does not implement SNAP. The Direct API key is only used by server-side code and is not returned to the browser.
