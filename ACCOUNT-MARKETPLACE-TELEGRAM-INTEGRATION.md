# Account Marketplace + Telegram Embed

Telegram post management is now part of the Account Marketplace upload form.

## Admin workflow
1. Open Admin Panel -> Account Marketplace.
2. Upload one preview image and fill in the account details.
3. Add the public Telegram post URL (`https://t.me/USERNAME/POST_ID`) in the same form.
4. Submit once. There is no separate Telegram product form/menu.

## Customer workflow
- Marketplace cards continue to use the uploaded preview image.
- The account detail page shows account information and embeds the linked public Telegram post.
- The standalone `/telegram-products` page redirects to `/account`.
- The old admin `/telegram-products` route redirects to the Account Marketplace admin page.

## Required database migration
Run `supabase/migrations/202612160003_account_listing_telegram_embed.sql` in the Supabase SQL Editor before deploying this version. It adds `telegram_url`, `telegram_username`, and `telegram_post_id` to `account_listings`.

Existing listings are not deleted. Existing records without a Telegram URL remain visible; newly uploaded accounts require a Telegram URL.

## Notes
The old `telegram_products` table/API is retained for compatibility and rollback, but it is no longer linked from the admin dashboard or used by the customer-facing account marketplace.
