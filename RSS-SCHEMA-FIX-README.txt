AJRASTORE RSS SCHEMA FIX

Use this package as the updated source replacing the previous AJRASTORE-UPDATE-ALL-REVISIONS source.

DATABASE STEP (required before deploying the source):
1. Open the MAIN Supabase project SQL Editor.
2. Run only: supabase/RSS-SCHEMA-JRAPAY-FIX.sql
3. Do NOT rerun the old ALL-IN-ONE-MIGRATION.sql or old public-schema JraPay migration. Those files describe the legacy public layout.
4. Confirm schema `rss` remains listed under Supabase API Exposed schemas.

SOURCE CHANGES:
- RSS checkout writes customers, transactions, orders, and order notifications to schema rss.
- Member overview reads RSS transactions.
- Payment status, tracking, QRIS webhook, and JraPay RPCs use schema rss.
- Qolbi Ajra RSS order/payment/customer/product/supplier views use schema rss; main admin expenses/settings/audit remain public.
- Supplier submission helper uses RSS orders/submission claims/logs.
- JraPay functions debit rss.member_wallets and record rss.wallet_transactions atomically with RSS transaction confirmation.
- Member auth trigger creates new profiles and wallets in rss.

IMPORTANT:
- The SQL is additive and preserves existing rows. It repairs RSS-internal foreign keys only when they still point to legacy public tables.
- Test a small checkout using JraPay and QRIS in staging/test mode before enabling production traffic.
- A successful SQL run is not proof of provider delivery; verify the payment webhook and supplier submission separately.
