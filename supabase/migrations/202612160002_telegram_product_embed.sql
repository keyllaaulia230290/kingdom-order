create table if not exists public.telegram_products (
  id uuid primary key default gen_random_uuid(),
  telegram_url text not null,
  channel_username text not null,
  post_id bigint not null check (post_id > 0),
  status boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint telegram_products_url_unique unique (telegram_url)
);
create index if not exists telegram_products_public_order_idx on public.telegram_products (status, sort_order, created_at desc);
alter table public.telegram_products enable row level security;
drop policy if exists "Public can read active Telegram products" on public.telegram_products;
create policy "Public can read active Telegram products" on public.telegram_products for select to anon, authenticated using (status = true);
