-- Additive homepage controls. Existing catalogue rows are promoted in place,
-- preserving their slugs, artwork and existing service destinations.
alter table public.product_catalog
  add column if not exists is_popular boolean not null default false,
  add column if not exists target_url text;

update public.product_catalog
set is_popular = true
where slug in ('rss-otomatis-24-jam', 'bot-bank-farm');

insert into public.product_catalog
  (slug, name, category, description, image_url, price_label, is_active, is_coming_soon, sort_order, checkout_type, is_popular, target_url)
values
  ('top-up-all-game', 'TOP UP ALL GAME', 'TOP UP', 'Top up game favoritmu dengan proses praktis.', '/products/game-art-4-1.webp', 'Buka layanan', true, false, 20, null, true, 'https://topup.ajragaming.com')
on conflict (slug) do update set
  is_popular = true,
  image_url = coalesce(public.product_catalog.image_url, excluded.image_url),
  target_url = coalesce(public.product_catalog.target_url, excluded.target_url);
