# AJRAGAMING — Combined Update 16 December 2026

## Included
- Retains the existing AJRAGAMING site, admin, account marketplace, member portal, WhatsApp worker, supplier worker, and existing integrations.
- KiPay Direct QRIS integration for new QRIS payment creation and webhook verification. Existing BuatQRIS routes remain only for checking/handling previously issued invoices during transition.
- Telegram Product Embed: admin CRUD, public catalog, official Telegram Post Widget, per-post loading/error state, public-link validation, active toggle, and sort order.
- Account marketplace filters remain optional; empty Born Kingdom / Max Kingdom / price filters do not restrict results.
- Account listing upload now requires exactly one preview image.

## Required setup before deployment
1. Add server-side `KIPAY_BASE_URL`, `KIPAY_API_KEY`, and `KIPAY_WEBHOOK_SECRET` to production environment. Do not expose them with `NEXT_PUBLIC_`.
2. Set the KiPay project webhook to `https://ajragaming.com/api/webhooks/kipay` (or the actual production domain).
3. Run the SQL migrations in Supabase in order, including:
   - `supabase/migrations/202612160001_kipay_qris_migration.sql`
   - `supabase/migrations/202612160002_telegram_product_embed.sql`
4. Deploy using the existing repository's GitHub deployment workflow. Do not replace the current deployment platform settings.
5. Admin Telegram management: `/calonpengusahasuksessebelum20tahun/telegram-products`.
6. Public Telegram catalog: `/telegram-products`.

## Validation status
The source changes are included, but this environment does not have project dependencies installed, so a full Next.js build, lint, browser QA, Supabase migration execution, KiPay sandbox/live payment, and Telegram live embed test have not been performed. Run `npm ci`, `npm run lint`, and `npm run build` in the project before production deployment. Test KiPay in Sandbox first. Keep the previous QRIS provider credentials/webhook until all outstanding old invoices are settled or expired.
