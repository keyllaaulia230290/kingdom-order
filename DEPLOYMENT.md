# Deployment checklist

1. Install dependencies with `npm ci` and verify `npm run lint` + `npm run build`.
2. Configure all required environment variables from `.env.example` in the deployment platform.
3. Apply outstanding Supabase migrations in order, including the two 8 Dec 2026 migrations.
4. Configure WAHA QR session, webhook secret, and the notification worker.
5. Configure the JualanRSS API worker and verify it does not overlap with any legacy Playwright worker.
6. Verify BuatQRIS webhook signature and payment callbacks.
7. Add `ajragaming.com` to Cloudflare, set it as primary, configure SSL and redirects.
8. Update Supabase Auth Site URL/callbacks, WAHA webhook, and payment webhook destinations.
9. Run staging tests for registration/login OTP, every product checkout, promo codes, JraPay, payment callbacks, notifications to customer/admin, supplier submit/status, admin pages, and mobile layouts.
10. Only after all tests pass, switch production DNS/redirects and monitor logs.

Never deploy `.env` files or expose service-role/payment/WAHA secrets to the browser.
