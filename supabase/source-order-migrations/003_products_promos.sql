-- AJRASTORE products and promotions compatibility migration.
-- Supports both the earlier starter schema and the current website schema.

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  price integer not null check (price >= 0),
  cost_price integer not null default 0 check (cost_price >= 0),
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products add column if not exists description text not null default '';
alter table public.products add column if not exists cost_price integer not null default 0;
alter table public.products add column if not exists is_active boolean not null default true;
alter table public.products add column if not exists updated_at timestamptz not null default now();

do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='products' and column_name='active') then
    execute 'update public.products set is_active = active where is_active is distinct from active';
  end if;
end $$;

create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value integer not null check (discount_value > 0),
  min_purchase integer not null default 0 check (min_purchase >= 0),
  max_discount integer null check (max_discount is null or max_discount >= 0),
  usage_limit integer null check (usage_limit is null or usage_limit > 0),
  usage_count integer not null default 0 check (usage_count >= 0),
  starts_at timestamptz null,
  ends_at timestamptz null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.promo_codes add column if not exists min_purchase integer not null default 0;
alter table public.promo_codes add column if not exists max_discount integer;
alter table public.promo_codes add column if not exists usage_limit integer;
alter table public.promo_codes add column if not exists usage_count integer not null default 0;
alter table public.promo_codes add column if not exists ends_at timestamptz;
alter table public.promo_codes add column if not exists is_active boolean not null default true;
alter table public.promo_codes add column if not exists updated_at timestamptz not null default now();

do $$ begin
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='promo_codes' and column_name='active') then
    execute 'update public.promo_codes set is_active = active where is_active is distinct from active';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='promo_codes' and column_name='max_uses') then
    execute 'update public.promo_codes set usage_limit = max_uses where usage_limit is null and max_uses is not null';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='promo_codes' and column_name='used_count') then
    execute 'update public.promo_codes set usage_count = used_count where usage_count = 0 and used_count is not null';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='public' and table_name='promo_codes' and column_name='expires_at') then
    execute 'update public.promo_codes set ends_at = expires_at where ends_at is null and expires_at is not null';
  end if;
end $$;

alter table public.transactions add column if not exists promo_code text;

insert into public.products (code,name,price,description) values
('44444','RSS 44444',15000,'4B Food • 4B Stone • 4B Wood • 4B Ore • 4B Gold'),
('44442','RSS 44442',13000,'Paket resource 44442'),
('44440','RSS 44440',10000,'Paket resource 44440'),
('22222','RSS 22222',10000,'Paket resource 22222')
on conflict (code) do nothing;

alter table public.products enable row level security;
alter table public.promo_codes enable row level security;
-- Public access is provided through server-side API routes; no anon write policies.
