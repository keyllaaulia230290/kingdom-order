# Supplier workers

Folder `supplier/` contains independent VPS workers that read and update the Kingdom Order Supabase `rss` schema. The Next.js application does not need to run on a worker VPS.

## Workers

- `oldcat/` — Playwright Chromium worker for RSS SLOW. It uses OldCat vouchers and saves dispatch results and logs to Supabase.
- `winkyshop/` — Playwright Chromium worker for RSS FAST. It uses a separate WinkyShop voucher database and supports independent PM2 operation.
- `../supplier-worker/` — existing JualanRSS integration worker. JualanRSS is disabled for new orders by default; keep its source, configuration, database records, and history.

RSS FAST always routes to WinkyShop. RSS SLOW always routes to OldCat. A supplier that is offline, under maintenance, or out of matching voucher stock never receives another service's orders.

## Deployment notes

1. Apply the additive RSS migration in `../supabase/014_rss_fast_slow_winkyshop.sql` after the existing RSS migrations.
2. Upload the whole `oldcat/` and `winkyshop/` directories separately to their VPS folders, including package lock files and README.
3. Configure each worker with the same Supabase URL and service-role key in its private `.env` file.
4. Install dependencies with `npm ci`, then Chromium with `npx playwright install --with-deps chromium`.
5. Use the PM2 commands in each worker README. Each order uses atomic supplier-specific voucher reservation and each worker continues after an individual order error.

The screenshot and HTML artifacts in each `logs/` folder can contain voucher codes and customer game information. Keep those files private and do not upload them into source control.
