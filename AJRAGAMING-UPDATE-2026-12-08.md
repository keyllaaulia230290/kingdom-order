# AJRAGAMING update — 8 December 2026

## Implemented in this source pass
- Updated source/docs primary site URL to `https://ajragaming.com` and documented DNS, Cloudflare, Supabase callback, WAHA webhook, and payment webhook cutover steps.
- Kept WhatsApp on self-hosted WAHA QR: text delivery, OTP, inbound webhook validation, admin QR pairing/status, and notification queue worker all use WAHA. No Meta Cloud API credentials or templates are required.
- Checkout for manual products now requires a logged-in member for both QRIS and JraPay; customer name, WhatsApp, and optional email are derived from the member profile, not typed again at checkout.
- Added optional email to member registration/profile persistence (migration required).
- Bot War free-trial request now uses the logged-in member profile and queues admin notification.
- Bot Help no longer asks for clan screenshot; remains one 30-account package, admin-configurable max KD, and command list page.
- Member portal cashback copy/preview reads the admin-configured cashback percentage.
- Added 10% JraPay default cashback migration; cashback remains configurable from Admin.
- Updated WhatsApp order flow Kingdom category labels to 1–1959, 1960–1999, and 2001–2011.
- Removed emoji codepoints from app TS/TSX UI source; normal icon symbols remain.

## New migrations
Run after earlier migrations are applied:
1. `supabase/migrations/202612080001_ajragaming_cashback_10_and_cloud_whatsapp.sql`
2. `supabase/migrations/202612080002_member_optional_email.sql`

## Required external setup (cannot be completed from source ZIP)
- Configure DNS/custom domains and Cloudflare SSL for `ajragaming.com`.
- Update Supabase Auth Site URL and redirect allowlist.
- Install WAHA on VPS, configure persistent session storage, API key, HTTPS reverse proxy, and webhook secret.
- Fill `.env.local` and `whatsapp-worker/.env` from the examples.
- Configure BuatQRIS and JualanRSS credentials and update their webhook endpoints.

## Verification
- `node --check` passed for both worker JavaScript files.
- TypeScript transpile syntax pass: 0 syntax diagnostics across 120 TS/TSX files.
- Full `npm ci`, ESLint, and Next.js production build were not completed because dependency installation timed out in this environment. Run locally before production deploy.
- Live WAHA, Supabase, BuatQRIS, JualanRSS, and DNS integration tests have not been run.
