alter table public.account_listings add column if not exists telegram_url text;
alter table public.account_listings add column if not exists telegram_username text;
alter table public.account_listings add column if not exists telegram_post_id bigint;
create index if not exists account_listings_telegram_post_idx on public.account_listings (telegram_username, telegram_post_id);
