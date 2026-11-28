-- AJRASTORE app schema migration (safe/idempotent; does not drop or truncate data)
-- Existing legacy tables bot_orders, bot_customers, bot_accounts, bot_order_keys, keys are preserved.
-- Run once in Supabase SQL Editor as project owner.

create extension if not exists pgcrypto;

-- Catalog used by homepage, product detail, checkout and admin.
create table if not exists public.product_catalog (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  category text not null,
  description text not null default '',
  image_url text not null default '',
  price_label text not null default '',
  is_active boolean not null default true,
  is_coming_soon boolean not null default false,
  sort_order integer not null default 0,
  checkout_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value numeric(14,2) not null check (discount_value >= 0),
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  max_uses integer,
  used_count integer not null default 0,
  created_at timestamptz not null default now(),
  check (max_uses is null or max_uses >= 0)
);

create table if not exists public.manual_orders (
  id uuid primary key default gen_random_uuid(),
  product_slug text not null,
  product_name text not null,
  category text not null,
  customer_name text not null,
  whatsapp text not null,
  email text,
  promo_code text,
  details jsonb not null default '{}'::jsonb,
  amount numeric(14,2) not null check (amount >= 0),
  discount_amount numeric(14,2) not null default 0,
  promo_id uuid references public.promo_codes(id) on delete set null,
  transaction_id text not null unique,
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','expired','failed','refunded')),
  work_status text not null default 'PENDING' check (work_status in ('PENDING','PREPARE','PROCESSING','COMPLETED')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.manual_order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.manual_orders(id) on delete cascade,
  old_status text,
  new_status text not null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  storage_path text not null,
  public_url text not null,
  alt_text text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.site_banners (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  image_url text not null,
  target_url text,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_promotions (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  image_url text not null,
  target_url text,
  is_active boolean not null default true,
  show_on_first_visit boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Durable WhatsApp outbox. Worker claims rows with status=pending/failed.
create table if not exists public.whatsapp_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  event_key text not null,
  recipient text not null,
  message text not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  attempt_count integer not null default 0,
  last_error text,
  provider_message_id text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(order_id,event_key)
);

create index if not exists manual_orders_created_at_idx on public.manual_orders(created_at desc);
create index if not exists manual_orders_payment_status_idx on public.manual_orders(payment_status);
create index if not exists whatsapp_outbox_pending_idx on public.whatsapp_notification_outbox(status,created_at) where status in ('pending','failed');
create index if not exists manual_order_history_order_idx on public.manual_order_status_history(order_id,created_at desc);

-- Keep updated_at current on tables that expose it.
create or replace function public.ajra_set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

do $$ declare t text; begin
  foreach t in array array['product_catalog','manual_orders','site_banners','site_promotions','whatsapp_notification_outbox'] loop
    execute format('drop trigger if exists %I on public.%I', 'trg_'||t||'_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.ajra_set_updated_at()', 'trg_'||t||'_updated_at', t);
  end loop;
end $$;

-- Record status transitions for the admin order history panel.
create or replace function public.ajra_log_manual_order_status() returns trigger language plpgsql as $$
begin
  if old.work_status is distinct from new.work_status then
    insert into public.manual_order_status_history(order_id,old_status,new_status)
    values(new.id,old.work_status,new.work_status);
  end if;
  return new;
end; $$;
drop trigger if exists trg_manual_order_status_history on public.manual_orders;
create trigger trg_manual_order_status_history after update of work_status on public.manual_orders
for each row execute function public.ajra_log_manual_order_status();

-- Storage buckets required by upload APIs. Existing buckets are not overwritten.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ajra-media','ajra-media',true,10485760,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('manual-order-uploads','manual-order-uploads',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- RLS enabled. Public can read only active storefront content; server APIs use service role.
alter table public.product_catalog enable row level security;
alter table public.site_banners enable row level security;
alter table public.site_promotions enable row level security;
alter table public.promo_codes enable row level security;
alter table public.manual_orders enable row level security;
alter table public.manual_order_status_history enable row level security;
alter table public.media_assets enable row level security;
alter table public.whatsapp_notification_outbox enable row level security;

drop policy if exists ajra_public_read_active_products on public.product_catalog;
create policy ajra_public_read_active_products on public.product_catalog for select to anon, authenticated using (is_active = true);
drop policy if exists ajra_public_read_active_banners on public.site_banners;
create policy ajra_public_read_active_banners on public.site_banners for select to anon, authenticated using (is_active = true);
drop policy if exists ajra_public_read_active_promotions on public.site_promotions;
create policy ajra_public_read_active_promotions on public.site_promotions for select to anon, authenticated using (is_active = true and show_on_first_visit = true);

-- No client-side policies for private orders, media metadata, promo codes or WhatsApp queue.
-- SUPABASE_SERVICE_ROLE_KEY is required by server routes and bypasses RLS.

-- Verify legacy tables expected by this project. This block does not modify them.
do $$ declare missing text[]; begin
  select array_agg(x) into missing from unnest(array['bot_orders','bot_customers','bot_accounts','bot_order_keys','keys']) x
  where to_regclass('public.'||x) is null;
  if missing is not null then
    raise notice 'Legacy tables not found (if intentionally unused, ignore): %', array_to_string(missing, ', ');
  end if;
end $$;

select 'AJRASTORE migration completed. Existing legacy tables/data were not dropped or truncated.' as result;
