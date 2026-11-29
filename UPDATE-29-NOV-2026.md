# AJRASTORE update — 29 November 2026

## Implemented in this package
- RSS Manual Kingdom maximum is K1950, validated in checkout and server order creation (including typed target text).
- Full Prison Attack Manual is priced at Rp1,500 per head in checkout and server amount calculation.
- BOT TRACKER and JASA GRIM REAPER are Coming Soon catalog entries.
- Checkout text inputs keep a white background and dark text when focused/autofilled.
- Admin manual-order details are shown as labeled fields instead of a raw JSON block.
- Admin bot-account list now shows customer WhatsApp and recent notification status, with Send Bot Info, Send Reminder, and Send Expired actions.
- Added authenticated admin API for bot notifications.
- WhatsApp worker handles `#find <igg_id|nama_bot>` and `#list <nama_customer>`. Commands only return records belonging to the customer whose registered phone matches the sender number.
- WhatsApp worker scans bot expiry dates and queues H-7, H-3, H-1, and expired notifications with a unique `(bot_account_id,event_key)` log key to prevent duplicate lifecycle sends.
- Worker retries failed bot-notification log entries. Manual bot messages are also sent through the existing Baileys worker; no second WhatsApp connection was introduced.

## Required Supabase step
Run `supabase/migrations/202611290001_ajrastore_requested_updates.sql` in Supabase SQL Editor. It is additive/upsert-based and does not drop or truncate data. It creates `bot_notification_log` and adds the `message` column safely.

## Worker deployment
Deploy the updated `whatsapp-worker/src/index.js` to the existing VPS worker directory, preserving the existing `.env` and `auth_info` folder. Required existing environment variables remain `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Restart the existing worker process after the migration has completed. Do not delete `auth_info` or re-link WhatsApp unless the session is already logged out.

## Admin deployment
Deploy the Next.js project as usual. Keep existing Vercel environment variables, especially `AJRA_ADMIN_API_TOKEN`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

## Validation
- `node --check whatsapp-worker/src/index.js` passes.
- Next.js production build could not be run in this environment because `npm ci` timed out and the npm cache does not contain all locked packages. Run `npm ci` and `npm run build` in the project environment before production deployment.
- Live Supabase/WhatsApp delivery has not been exercised from this environment. Apply the migration before enabling the updated worker.
