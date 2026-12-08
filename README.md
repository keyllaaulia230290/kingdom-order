# AJRAGAMING

Next.js 16 / React / TypeScript / Supabase / Cloudflare project for Lords Mobile services.

Included modules:
- RSS order using Paste Target text format.
- Member login and registration by WhatsApp OTP.
- Member portal, JraPay wallet, deposit cashback, order history, and linked Bot Bank/Farm accounts.
- Bot Bank/Farm, Bot Help, Bot War, Full Prison, and GB Kills product flows.
- Admin-managed catalog, prices, promo codes, site content, media, giveaway, manual orders, and finance.
- JualanRSS REST API supplier worker.
- WAHA QR WhatsApp notification worker and inbound webhook.

Primary production domain target: `https://ajragaming.com`.

Setup: see `INSTALLATION.md` and `WAHA-SETUP.md`.

Important: source-level implementation does not mean production integration is active. Apply the required Supabase migrations, configure WAHA URL/API key/QR session, Cloudflare domain, BuatQRIS, and JualanRSS credentials, then run build and staging smoke tests before DNS cutover. This archive does not contain production secrets.
