# Telegram Product Embed

- Admin: `/calonpengusahasuksessebelum20tahun/telegram-products` (requires existing admin session cookie).
- Public catalog: `/telegram-products`.
- Admin API validates only public `https://t.me/USERNAME/POST_ID` links and stores normalized URL/channel/post ID.
- Run `supabase/migrations/202612160002_telegram_product_embed.sql` before deploy.
- Embeds use the official `https://telegram.org/js/telegram-widget.js?22` widget. Telegram controls the post content; posts/channels must be public and embeddable.
- Each embed has isolated loading/error state; Telegram's script is loaded per widget URL and browser caching prevents repeated downloads.
