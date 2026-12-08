# Changelog

## WAHA QR migration
- Replaced Meta Cloud API send adapter with WAHA REST API over a VPS-hosted QR-paired WhatsApp session.
- Replaced outbound worker provider and environment variables.
- Added admin session status/start/QR proxy endpoints and QR panel on WhatsApp Auto Order admin page.
- Switched inbound webhook validation to a configured secret header and adapted inbound messages to WAHA events.
- Member OTP is delivered as a WhatsApp text message through the paired WAHA session; no Meta template is required.
- Added `WAHA-SETUP.md`.

## 7 Desember 2026 — implementation continuation
- Added the initial inbound webhook and idempotent event storage (provider adapter later migrated to WAHA in the section above).
- Added RSS WhatsApp interactive service/range/product flow, QRIS creation, payment-confirmation transition, strict Castle location parsing, supplier submission, and manual handoff.
- Added Admin pages for WhatsApp conversations and Bot War trial approvals.
- Replaced supplier worker's Playwright/Chromium implementation with JualanRSS REST API status polling.
- Added Bot War paid checkout and admin-approved configurable-duration free trial.
- Added Bot Help price/KD settings and Bot War pricing/trial settings to Admin Settings.
- Required member authentication for RSS website checkout and used the saved member profile instead of buyer input fields.
- Applied configured member discount and JraPay deposit cashback values.
- Added product scope support to RSS promo codes.
- Added shared cookie consent UI.
- Added migration `202612070003_ajragaming_botwar_and_supplier_api.sql`.

## Earlier implementation passes
- AJRAGAMING branding, Bot Help/Full Prison/GB Kills catalog changes, Cloud API outbound sender, and prior additive migrations are documented in earlier changelog sections and migration files.

## Member & Website Administration completion pass

- Replaced member email/password form with WhatsApp OTP login/registration; OTP delivery provider was later migrated to WAHA QR.
- Added hashed OTP challenges with 5-minute expiry, 60-second resend cooldown, five-attempt cap, and single-use verification.
- OTP verification creates/updates the Supabase Auth session so existing authenticated member APIs and checkout continue to use Supabase user IDs.
- Linked member profiles to legacy Bot Bank/Farm customer records by normalized WhatsApp number; member overview lists matching bots and includes a renewal handoff to configured support WhatsApp.
- Extended Admin → Pengaturan with logo, favicon, brand copy, owner/CS imagery, social links, Media Library upload, homepage banner management, and popup promotion management.
- Applied a unified blue visual system to global chrome, member portal/auth, RSS checkout, giveaway, and legacy service panels with responsive layout adjustments.
- Added migration `202612070004_member_otp_content_and_bot_link.sql` and OTP environment settings; delivery now uses WAHA.
