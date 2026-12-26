# WinkyShop Worker

Standalone Playwright Chromium worker for paid RSS FAST orders. It reads and updates the Kingdom Order Supabase `rss` schema. It does not need the Next.js application running and uses the same service-role database connection pattern as `supplier/oldcat`.

The worker opens `https://winkyshoprssauto.com`, enters the reserved matching voucher into `KEY CODE`, pastes the exact customer Game Information into `PASTE TARGET`, waits for the supplier auto-fill, checks required delivery fields, checks the confirmation box, and clicks `Redeem Now` once. The order is marked as forwarded only after the visible `Order Dispatched` confirmation appears. It does not claim that the customer has received RSS.

## Database setup

Apply `supabase/014_rss_fast_slow_winkyshop.sql` to the main Kingdom Order Supabase project after the existing RSS migrations, including `013_oldcat_browser_supplier.sql`. This migration adds the independent FAST/SLOW catalogues, WinkyShop voucher and worker tables, supplier maintenance fields, payment routing, and atomic claims. Existing order and supplier history remains in place.

## Requirements and installation

- Ubuntu VPS 22.04 or newer.
- Node.js 20 or newer and npm.
- Network access to Supabase and `https://winkyshoprssauto.com`.
- The same Kingdom Order Supabase project used by the web application.

Upload only this folder to the VPS, for example `/opt/kingdom-order-winkyshop`:

```bash
cd /opt/kingdom-order-winkyshop
npm ci
npx playwright install --with-deps chromium
cp .env.example .env
nano .env
```

Set only the Supabase connection values and optional polling/browser settings in `.env`:

```dotenv
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
WINKYSHOP_POLL_MS=5000
WINKYSHOP_HEADLESS=true
WINKYSHOP_TIMEOUT_MS=60000
```

No WinkyShop login or extra API key is used. Keep `.env` private. The service-role key is required to call the restricted atomic database functions and must never be placed in the website client.

## Run with PM2

Test the worker process in the foreground without creating a real supplier order:

```bash
npm start
```

Install PM2 globally if it is not already available, then start and persist the worker:

```bash
npm install -g pm2
pm2 start src/index.js --name kingdom-winkyshop --cwd /opt/kingdom-order-winkyshop
pm2 save
pm2 status
pm2 logs kingdom-winkyshop
```

Restart or stop it with:

```bash
pm2 restart kingdom-winkyshop
pm2 stop kingdom-winkyshop
pm2 start kingdom-winkyshop
```

Each worker opens a fresh Chromium browser/context per order and closes it in `finally`. Heartbeats update every 15 seconds. Browser/website/database failures are logged and the polling loop continues. Errors before the submit boundary release a voucher and retry at most three times; unclear errors after the one submit click become `Manual Review` and keep the voucher reserved from reuse.

## Logs and sensitive data

Worker messages are stored in `rss.winkyshop_worker_logs` and shown in the Admin Panel. On browser failures, screenshots and HTML are saved under `logs/`. Those artifacts may contain voucher codes and customer Game Information; `.gitignore` excludes them. Treat them as private operational data.

## Check status

Supplier online/maintenance state, worker heartbeat, current order, voucher count, product catalogue, order counts, and logs are visible at Admin Panel → RSS Suppliers. FAST is fixed to WinkyShop and SLOW is fixed to OldCat; the worker never redirects an order to another supplier.
