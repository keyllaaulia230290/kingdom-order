-- AJRASTORE UNIFIED DATABASE MIGRATION
-- Review/backup the existing Supabase project before execution.
-- Run this file ONCE in the Supabase project configured for the unified www.ajra.store app.
-- It preserves existing main-site tables and adds Order RSS/member/JraPay/Giveaway structures.
-- Do not run this against a different production project without checking its current schema.



-- >>> SOURCE: AJRASTORE-COMPLETE-APP-MIGRATION.sql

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


-- >>> SOURCE: 001_order_schema.sql

-- AJRASTORE starter schema. Review RLS policies before production.
create extension if not exists pgcrypto;

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  whatsapp text not null,
  created_at timestamptz not null default now()
);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  description text not null default '',
  price integer not null check (price >= 0),
  cost_price integer not null default 0 check (cost_price >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  order_number text unique not null,
  customer_id uuid references customers(id),
  subtotal integer not null,
  discount integer not null default 0,
  tax integer not null default 0,
  total integer not null,
  payment_status text not null default 'waiting_payment',
  payment_reference text,
  payment_url text,
  payment_qr_string text,
  payment_provider_total integer,
  payment_expires_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions(id) on delete cascade,
  product_code text not null,
  player_name text not null,
  guild text not null,
  kingdom integer not null check (kingdom between 1 and 1985),
  x integer not null,
  y integer not null,
  quantity integer not null default 1 check (quantity > 0),
  supplier_order_id text,
  screenshot_path text,
  terms_agreed boolean not null default false,
  terms_agreed_at timestamptz,
  delivery_status text not null default 'waiting_payment',
  created_at timestamptz not null default now()
);

create table if not exists promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value integer not null check (discount_value > 0),
  min_purchase integer not null default 0 check (min_purchase >= 0),
  max_discount integer null check (max_discount is null or max_discount >= 0),
  usage_limit integer null check (usage_limit is null or usage_limit > 0),
  usage_count integer not null default 0,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists payment_logs (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid references transactions(id),
  provider text not null,
  event_id text,
  payload jsonb,
  created_at timestamptz not null default now(),
  unique(provider, event_id)
);

create table if not exists supplier_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id),
  event_type text not null,
  response jsonb,
  created_at timestamptz not null default now()
);

create table if not exists app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into products(code,name,description,price) values
('44444','RSS 44444','4B Food, Stone, Wood, Ore, Gold',15000),
('44442','RSS 44442','Paket resource 44442',13000),
('44440','RSS 44440','Paket resource 44440',10000),
('22222','RSS 22222','Paket resource 22222',10000)
on conflict(code) do nothing;

-- Do not enable public writes. Use trusted server routes with service-role key,
-- and configure Row Level Security + policies before production.


create index if not exists idx_transactions_created_at on transactions(created_at desc);
create index if not exists idx_transactions_payment_status on transactions(payment_status);
create index if not exists idx_orders_transaction_id on orders(transaction_id);
create index if not exists idx_orders_delivery_status on orders(delivery_status);

-- Private bucket for customer-provided location screenshots. Uploads are performed
-- by the server using the Supabase service-role key; do not expose that key in the browser.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('order-screenshots', 'order-screenshots', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 8388608, allowed_mime_types = array['image/jpeg','image/png','image/webp'];


-- Public traffic uses server API routes; direct table access stays restricted.
alter table public.customers enable row level security;
alter table public.products enable row level security;
alter table public.transactions enable row level security;
alter table public.orders enable row level security;
alter table public.promo_codes enable row level security;
alter table public.payment_logs enable row level security;
alter table public.supplier_logs enable row level security;
alter table public.app_settings enable row level security;

-- Public product reads are not required because /api/products is server-backed.
-- No anon write/read policies are intentionally created for customer or payment data.


alter table public.transactions alter column payment_status set default 'waiting_payment';


-- >>> SOURCE: 002_maintenance_mode.sql

-- AJRASTORE Maintenance Mode
create table if not exists public.site_settings (
  setting_key text primary key,
  setting_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.site_settings (setting_key, setting_value)
values ('maintenance_mode', jsonb_build_object(
  'enabled', false,
  'title', 'Kami Sedang Melakukan Pemeliharaan',
  'message', 'AJRASTORE sedang menjalani pemeliharaan sistem. Silakan kembali beberapa saat lagi.',
  'estimated', 'Kami akan segera kembali.'
))
on conflict (setting_key) do nothing;

alter table public.site_settings enable row level security;
-- Access is performed only through server-side service-role API routes.


-- >>> SOURCE: 003_products_promos.sql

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


-- >>> SOURCE: 004_legacy_supplier_tables.sql

-- AJRASTORE supplier automation schema. Run once in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.supplier_keys (
  id uuid primary key default gen_random_uuid(),
  product_code text not null unique references public.products(code) on update cascade,
  key_ciphertext text not null,
  max_uses integer not null default 10 check (max_uses > 0),
  used_uses integer not null default 0 check (used_uses >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.supplier_key_history (
  id uuid primary key default gen_random_uuid(),
  product_code text not null,
  key_fingerprint text not null,
  max_uses integer not null,
  used_uses integer not null default 0,
  retired_at timestamptz not null default now()
);

alter table public.orders add column if not exists supplier_status text not null default 'QUEUED';
alter table public.orders add column if not exists supplier_attempted_at timestamptz;
alter table public.orders add column if not exists supplier_error text;
alter table public.orders add column if not exists supplier_last_checked_at timestamptz;
alter table public.orders add column if not exists supplier_key_product_code text;

create table if not exists public.supplier_jobs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  state text not null default 'QUEUED' check (state in ('QUEUED','PROCESSING','COMPLETED','MANUAL_REVIEW','CANCELLED')),
  locked_at timestamptz,
  finished_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.supplier_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  event_type text not null,
  response jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.whatsapp_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  recipient text not null,
  message text not null,
  state text not null default 'PENDING' check (state in ('PENDING','SENDING','SENT','FAILED')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists supplier_jobs_state_created_idx on public.supplier_jobs(state, created_at);
create index if not exists whatsapp_outbox_state_created_idx on public.whatsapp_outbox(state, created_at);
create index if not exists orders_supplier_status_idx on public.orders(supplier_status);

-- Create a job for already-paid queued orders. Webhook remains unchanged.
insert into public.supplier_jobs(order_id)
select o.id from public.orders o
join public.transactions t on t.id = o.transaction_id
where t.payment_status = 'paid' and o.delivery_status = 'queued'
on conflict (order_id) do nothing;

-- RLS enabled; access only through trusted service-role worker/admin routes.
alter table public.supplier_keys enable row level security;
alter table public.supplier_key_history enable row level security;
alter table public.supplier_jobs enable row level security;
alter table public.whatsapp_outbox enable row level security;
alter table public.supplier_logs enable row level security;


-- >>> SOURCE: 005_legacy_supplier_functions.sql

-- AJRASTORE supplier automation RPCs and key lifecycle.
-- Run after 001_supplier_automation.sql in Supabase SQL Editor.
-- This migration is designed to be re-runnable.

-- Allow historical supplier keys to remain while only one active key exists per product.
alter table public.supplier_keys drop constraint if exists supplier_keys_product_code_key;
create unique index if not exists supplier_keys_one_active_per_product
  on public.supplier_keys(product_code) where is_active = true;

create table if not exists public.supplier_key_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  supplier_key_id uuid not null references public.supplier_keys(id),
  product_code text not null,
  state text not null default 'RESERVED' check (state in ('RESERVED','CONSUMED','RELEASED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.supplier_key_reservations enable row level security;

create or replace function public.claim_supplier_job()
returns setof public.supplier_jobs
language sql
security definer
set search_path = public
as $$
  with next_job as (
    select id
    from public.supplier_jobs
    where state = 'QUEUED'
    order by created_at asc
    limit 1
    for update skip locked
  )
  update public.supplier_jobs j
  set state = 'PROCESSING', locked_at = now(), updated_at = now()
  from next_job n
  where j.id = n.id
  returning j.*;
$$;

create or replace function public.recover_stale_supplier_jobs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare recovered_count integer;
begin
  with recovered as (
    update public.supplier_jobs j
    set state = 'QUEUED', locked_at = null,
        error_message = 'Recovered safely: supplier submission had not started.',
        updated_at = now()
    from public.orders o
    join public.transactions t on t.id = o.transaction_id
    where j.order_id = o.id
      and j.state = 'PROCESSING'
      and j.locked_at < now() - interval '30 minutes'
      and o.delivery_status = 'queued'
      and o.supplier_status = 'QUEUED'
      and o.supplier_order_id is null
      and t.payment_status = 'paid'
    returning j.id
  )
  select count(*) into recovered_count from recovered;
  return recovered_count;
end;
$$;

create or replace function public.reserve_supplier_key(
  p_order_id uuid,
  p_product_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_reservation public.supplier_key_reservations%rowtype;
  selected_key public.supplier_keys%rowtype;
  new_used integer;
begin
  select * into existing_reservation
  from public.supplier_key_reservations
  where order_id = p_order_id
  for update;

  if found then
    return jsonb_build_object(
      'success', false,
      'reason', 'RESERVATION_ALREADY_EXISTS',
      'state', existing_reservation.state
    );
  end if;

  select * into selected_key
  from public.supplier_keys
  where product_code = p_product_code
    and is_active = true
    and used_uses < max_uses
  order by created_at desc
  limit 1
  for update;

  if not found then
    return jsonb_build_object('success', false, 'reason', 'KEY_UNAVAILABLE');
  end if;

  insert into public.supplier_key_reservations(order_id, supplier_key_id, product_code)
  values (p_order_id, selected_key.id, p_product_code);

  new_used := selected_key.used_uses + 1;
  update public.supplier_keys
  set used_uses = new_used,
      is_active = (new_used < max_uses),
      updated_at = now()
  where id = selected_key.id;

  return jsonb_build_object(
    'success', true,
    'product_code', p_product_code,
    'supplier_key_id', selected_key.id,
    'remaining_uses', greatest(selected_key.max_uses - new_used, 0)
  );
end;
$$;

create or replace function public.finish_supplier_reservation(
  p_order_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  reservation public.supplier_key_reservations%rowtype;
  key_row public.supplier_keys%rowtype;
  new_used integer;
begin
  if p_action not in ('CONSUMED', 'RELEASED') then
    return jsonb_build_object('success', false, 'reason', 'INVALID_ACTION');
  end if;

  select * into reservation
  from public.supplier_key_reservations
  where order_id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'reason', 'NOT_FOUND');
  end if;

  if reservation.state <> 'RESERVED' then
    return jsonb_build_object('success', false, 'reason', 'ALREADY_FINISHED', 'state', reservation.state);
  end if;

  if p_action = 'RELEASED' then
    select * into key_row
    from public.supplier_keys
    where id = reservation.supplier_key_id
    for update;

    if not found then
      return jsonb_build_object('success', false, 'reason', 'KEY_NOT_FOUND');
    end if;

    new_used := greatest(key_row.used_uses - 1, 0);
    update public.supplier_keys
    set used_uses = new_used,
        is_active = (new_used < max_uses),
        updated_at = now()
    where id = key_row.id;
  end if;

  update public.supplier_key_reservations
  set state = p_action, updated_at = now()
  where id = reservation.id;

  return jsonb_build_object('success', true, 'state', p_action);
end;
$$;

create or replace function public.rotate_supplier_key(
  p_product_code text,
  p_key_ciphertext text,
  p_old_fingerprint text,
  p_expected_old_key_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  old_key public.supplier_keys%rowtype;
  new_key public.supplier_keys%rowtype;
begin
  select * into old_key
  from public.supplier_keys
  where product_code = p_product_code
  order by created_at desc
  limit 1
  for update;

  if found then
    if p_expected_old_key_id is distinct from old_key.id then
      return jsonb_build_object('success', false, 'reason', 'LATEST_KEY_CHANGED');
    end if;

    insert into public.supplier_key_history(product_code, key_fingerprint, max_uses, used_uses, retired_at)
    values (old_key.product_code, coalesce(p_old_fingerprint, 'UNAVAILABLE'), old_key.max_uses, old_key.used_uses, now());

    update public.supplier_keys
    set is_active = false, updated_at = now()
    where id = old_key.id;
  elsif p_expected_old_key_id is not null then
    return jsonb_build_object('success', false, 'reason', 'LATEST_KEY_NOT_FOUND');
  end if;

  insert into public.supplier_keys(product_code, key_ciphertext, max_uses, used_uses, is_active)
  values (p_product_code, p_key_ciphertext, 10, 0, true)
  returning * into new_key;

  return jsonb_build_object('success', true, 'id', new_key.id, 'product_code', new_key.product_code);
end;
$$;

revoke all on function public.claim_supplier_job() from public;
revoke all on function public.recover_stale_supplier_jobs() from public;
revoke all on function public.reserve_supplier_key(uuid, text) from public;
revoke all on function public.finish_supplier_reservation(uuid, text) from public;
revoke all on function public.rotate_supplier_key(text, text, text, uuid) from public;

grant execute on function public.claim_supplier_job() to service_role;
grant execute on function public.recover_stale_supplier_jobs() to service_role;
grant execute on function public.reserve_supplier_key(uuid, text) to service_role;
grant execute on function public.finish_supplier_reservation(uuid, text) to service_role;
grant execute on function public.rotate_supplier_key(text, text, text, uuid) to service_role;

create index if not exists supplier_key_reservations_state_idx
  on public.supplier_key_reservations(state, created_at);


-- >>> SOURCE: 006_master_system_upgrade.sql

-- AJRASTORE master-system upgrade.
-- Additive migration: backup Supabase first. Does not drop business data.

-- 1) Kingdom service limit: 1..1985.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.orders'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%kingdom%'
  loop
    execute format('alter table public.orders drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.orders drop constraint if exists orders_kingdom_1_1985_check;
alter table public.orders add constraint orders_kingdom_1_1985_check check (kingdom between 1 and 1985) not valid;
alter table public.orders validate constraint orders_kingdom_1_1985_check;

alter table public.transactions add column if not exists payment_provider_total integer;
alter table public.products add column if not exists cost_price integer not null default 0;

-- 2) Normalize payment statuses while preserving all transaction records.
update public.transactions set payment_status = 'waiting_payment' where lower(payment_status) in ('pending','waiting','unpaid');
update public.transactions set payment_status = 'expired' where lower(payment_status) in ('cancelled','canceled');
update public.transactions set payment_status = 'paid' where lower(payment_status) in ('success','settled');
update public.transactions set payment_status = 'expired' where lower(payment_status) in ('timeout','cancelled_expired');
alter table public.transactions alter column payment_status set default 'waiting_payment';
do $$ begin
  alter table public.transactions add constraint transactions_payment_status_check check (payment_status in ('waiting_payment','paid','failed','expired')) not valid;
exception when duplicate_object then null; end $$;
-- NOT VALID keeps legacy unknown historical values readable while enforcing new writes.

alter table public.orders add column if not exists terms_agreed boolean not null default false;
alter table public.orders add column if not exists terms_agreed_at timestamptz;

-- 3) Supplier jobs and operational telemetry.
alter table public.supplier_jobs add column if not exists attempt_count integer not null default 0;
alter table public.supplier_jobs add column if not exists available_at timestamptz not null default now();
alter table public.supplier_jobs add column if not exists started_at timestamptz;
create index if not exists supplier_jobs_claim_idx on public.supplier_jobs(state, available_at, created_at);

create table if not exists public.whatsapp_event_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null check (event_type in ('order_created','payment_confirmed','delivery_processing','delivery_submitted','manual_review','order_cancelled')),
  recipient text not null,
  message text not null,
  state text not null default 'PENDING' check (state in ('PENDING','SENDING','SENT','FAILED')),
  attempts integer not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique(order_id, event_type)
);
create index if not exists whatsapp_event_outbox_state_idx on public.whatsapp_event_outbox(state, created_at);

create table if not exists public.worker_heartbeats (
  worker_id text primary key,
  status text not null default 'online',
  current_order_id uuid references public.orders(id) on delete set null,
  last_seen_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_email text,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  amount integer not null check (amount >= 0),
  note text not null default '',
  spent_at date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  setting_key text primary key,
  setting_value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.site_settings(setting_key, setting_value)
values
 ('store_name', '"AJRASTORE"'::jsonb),
 ('max_kingdom', '1985'::jsonb),
 ('support_whatsapp', '""'::jsonb),
 ('maintenance_mode', '{"enabled":false,"title":"Kami Sedang Melakukan Pemeliharaan","message":"AJRASTORE sedang menjalani pemeliharaan sistem. Silakan kembali beberapa saat lagi.","estimated":"Kami akan segera kembali."}'::jsonb)
on conflict (setting_key) do nothing;

-- 4) Only the four supported WinkyShop products remain active by default.
update public.products set is_active = false where code not in ('44444','44442','44440','22222');
update public.products set is_active = true where code in ('44444','44442','44440','22222');

-- 5) Payment confirmation is atomic: transaction, order states and supplier jobs
-- are committed together. A unique supplier_jobs.order_id prevents duplicates.
create or replace function public.confirm_transaction_paid(
  p_transaction_id uuid,
  p_paid_at timestamptz default now(),
  p_source text default 'webhook',
  p_admin_email text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  tx public.transactions%rowtype;
  queued_count integer := 0;
begin
  select * into tx from public.transactions where id = p_transaction_id for update;
  if not found then return jsonb_build_object('success', false, 'reason', 'TRANSACTION_NOT_FOUND'); end if;
  if tx.payment_status = 'paid' then
    return jsonb_build_object('success', true, 'duplicate', true, 'transaction_id', tx.id);
  end if;
  if tx.payment_status <> 'waiting_payment' then
    return jsonb_build_object('success', false, 'reason', 'INVALID_PAYMENT_STATE', 'payment_status', tx.payment_status);
  end if;

  update public.transactions set payment_status = 'paid', paid_at = coalesce(p_paid_at, now()) where id = tx.id;

  with eligible as (
    update public.orders
       set delivery_status = 'queued', supplier_status = 'QUEUED', supplier_error = null
     where transaction_id = tx.id
       and delivery_status = 'waiting_payment'
     returning id
  ), inserted as (
    insert into public.supplier_jobs(order_id, state, available_at)
    select id, 'QUEUED', now() from eligible
    on conflict (order_id) do nothing
    returning id
  ) select count(*) into queued_count from inserted;

  insert into public.admin_audit_logs(admin_email, action, target_type, target_id, details)
  values (p_admin_email, 'payment_marked_paid', 'transaction', tx.id::text,
          jsonb_build_object('source', p_source, 'queued_jobs', queued_count));

  return jsonb_build_object('success', true, 'duplicate', false, 'transaction_id', tx.id, 'queued_jobs', queued_count);
end;
$$;

create or replace function public.recover_stale_supplier_jobs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  recovered_count integer := 0;
  review_count integer := 0;
begin
  -- Safe recovery: worker died before the irreversible supplier submit boundary.
  with recovered as (
    update public.supplier_jobs j
       set state = 'QUEUED', locked_at = null,
           available_at = now(),
           error_message = 'Recovered safely: supplier submit was not started.',
           updated_at = now()
      from public.orders o
      join public.transactions t on t.id = o.transaction_id
     where j.order_id = o.id
       and j.state = 'PROCESSING'
       and j.locked_at < now() - interval '30 minutes'
       and o.delivery_status = 'queued'
       and o.supplier_status = 'QUEUED'
       and o.supplier_attempted_at is null
       and o.supplier_order_id is null
       and t.payment_status = 'paid'
    returning j.id
  ) select count(*) into recovered_count from recovered;

  -- Uncertain recovery: the submit boundary was crossed. Never requeue automatically.
  with uncertain as (
    update public.supplier_jobs j
       set state = 'MANUAL_REVIEW', locked_at = null,
           error_message = 'Worker stopped after supplier submission may have started. Verify WinkyShop before any further action.',
           updated_at = now()
      from public.orders o
     where j.order_id = o.id
       and j.state = 'PROCESSING'
       and j.locked_at < now() - interval '30 minutes'
       and (o.supplier_status = 'SUBMITTING' or o.supplier_attempted_at is not null)
    returning o.id
  )
  update public.orders o
     set delivery_status = 'manual_review', supplier_status = 'MANUAL_REVIEW',
         supplier_error = 'Worker stopped after supplier submission may have started. Verify WinkyShop before any further action.'
    where o.id in (select id from uncertain);
  get diagnostics review_count = row_count;

  return recovered_count + review_count;
end;
$$;

create or replace function public.claim_supplier_job()
returns setof public.supplier_jobs
language sql
security definer
set search_path = public
as $$
  with next_job as (
    select id from public.supplier_jobs
    where state = 'QUEUED' and available_at <= now()
    order by created_at asc
    limit 1
    for update skip locked
  )
  update public.supplier_jobs j
     set state = 'PROCESSING', locked_at = now(), started_at = now(), attempt_count = attempt_count + 1, updated_at = now()
    from next_job n where j.id = n.id
  returning j.*;
$$;

create or replace function public.admin_set_payment_status(
  p_transaction_id uuid,
  p_status text,
  p_admin_email text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare tx public.transactions%rowtype;
begin
  if p_status not in ('paid','failed','expired') then
    return jsonb_build_object('success', false, 'reason', 'INVALID_STATUS');
  end if;
  select * into tx from public.transactions where id = p_transaction_id for update;
  if not found then return jsonb_build_object('success', false, 'reason', 'NOT_FOUND'); end if;
  if p_status = 'paid' then
    return public.confirm_transaction_paid(p_transaction_id, now(), 'admin_manual', p_admin_email);
  end if;
  if tx.payment_status <> 'waiting_payment' then
    return jsonb_build_object('success', false, 'reason', 'TRANSACTION_NOT_WAITING');
  end if;
  update public.transactions set payment_status = p_status where id = p_transaction_id;
  insert into public.admin_audit_logs(admin_email, action, target_type, target_id, details)
  values (p_admin_email, 'payment_status_changed', 'transaction', p_transaction_id::text, jsonb_build_object('status', p_status));
  return jsonb_build_object('success', true, 'payment_status', p_status);
end;
$$;


create or replace function public.admin_set_delivery_status(
  p_order_id uuid,
  p_status text,
  p_admin_email text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  o public.orders%rowtype;
  payment_state text;
begin
  if p_status not in ('queued','processing','submitted','manual_review','cancelled') then
    return jsonb_build_object('success', false, 'reason', 'INVALID_STATUS');
  end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found then return jsonb_build_object('success', false, 'reason', 'ORDER_NOT_FOUND'); end if;
  select payment_status into payment_state from public.transactions where id = o.transaction_id;

  if p_status = 'queued' then
    if payment_state <> 'paid' then return jsonb_build_object('success', false, 'reason', 'PAYMENT_NOT_PAID'); end if;
    if o.supplier_order_id is not null or o.supplier_attempted_at is not null or o.supplier_status in ('SUBMITTING','SUBMITTED') then
      return jsonb_build_object('success', false, 'reason', 'SUBMISSION_ALREADY_ATTEMPTED');
    end if;
    update public.orders set delivery_status = 'queued', supplier_status = 'QUEUED', supplier_error = null where id = o.id;
    insert into public.supplier_jobs(order_id, state, available_at, error_message, finished_at)
    values (o.id, 'QUEUED', now(), null, null)
    on conflict (order_id) do update set state = 'QUEUED', available_at = now(), error_message = null, finished_at = null, locked_at = null, updated_at = now();
  else
    update public.orders set delivery_status = p_status, supplier_status = upper(p_status) where id = o.id;
    if p_status in ('cancelled','manual_review') then
      update public.supplier_jobs set state = case when p_status = 'cancelled' then 'CANCELLED' else 'MANUAL_REVIEW' end,
        updated_at = now(), error_message = coalesce(error_message, 'Status diubah admin') where order_id = o.id and state in ('QUEUED','PROCESSING');
    end if;
  end if;

  insert into public.admin_audit_logs(admin_email, action, target_type, target_id, details)
  values (p_admin_email, 'delivery_status_changed', 'order', o.id::text, jsonb_build_object('status', p_status));
  return jsonb_build_object('success', true, 'delivery_status', p_status);
end;
$$;

revoke all on function public.confirm_transaction_paid(uuid,timestamptz,text,text) from public;
revoke all on function public.admin_set_payment_status(uuid,text,text) from public;
revoke all on function public.claim_supplier_job() from public;
revoke all on function public.admin_set_delivery_status(uuid,text,text) from public;
grant execute on function public.confirm_transaction_paid(uuid,timestamptz,text,text) to service_role;
grant execute on function public.admin_set_payment_status(uuid,text,text) to service_role;
grant execute on function public.claim_supplier_job() to service_role;
grant execute on function public.admin_set_delivery_status(uuid,text,text) to service_role;

alter table public.whatsapp_event_outbox enable row level security;
alter table public.worker_heartbeats enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.expenses enable row level security;
alter table public.site_settings enable row level security;


-- >>> SOURCE: 007_member_jrapay.sql

-- AJRASTORE Member + JraPay. Run after the existing AJRASTORE migrations.
create extension if not exists pgcrypto;

alter table public.orders drop constraint if exists orders_kingdom_1_1985_check;
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid='public.orders'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%kingdom%' loop
    execute format('alter table public.orders drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.orders add constraint orders_kingdom_1_1940_check check (kingdom between 1 and 1940) not valid;
alter table public.orders validate constraint orders_kingdom_1_1940_check;

alter table public.transactions add column if not exists member_id uuid references auth.users(id) on delete set null;
alter table public.transactions add column if not exists transaction_type text not null default 'order';

create table if not exists public.member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  whatsapp text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.member_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance bigint not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists public.wallet_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount bigint not null check (amount >= 20000),
  cashback bigint not null default 0,
  payment_reference text unique,
  payment_provider_total bigint,
  payment_url text,
  qr_image text,
  expires_at timestamptz,
  status text not null default 'waiting_payment' check (status in ('waiting_payment','paid','expired','failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  deposit_id uuid references public.wallet_deposits(id) on delete set null,
  type text not null check (type in ('deposit','cashback','purchase','refund','adjustment')),
  amount bigint not null,
  description text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists wallet_transactions_user_created_idx on public.wallet_transactions(user_id, created_at desc);
create index if not exists wallet_deposits_user_created_idx on public.wallet_deposits(user_id, created_at desc);

create or replace function public.create_member_for_auth_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.member_profiles(user_id, display_name, whatsapp)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name',''), coalesce(new.raw_user_meta_data->>'whatsapp',''))
  on conflict(user_id) do nothing;
  insert into public.member_wallets(user_id) values(new.id) on conflict(user_id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created_member on auth.users;
create trigger on_auth_user_created_member after insert on auth.users for each row execute function public.create_member_for_auth_user();

create or replace function public.confirm_wallet_deposit(p_deposit_id uuid, p_paid_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path=public as $$
declare d public.wallet_deposits%rowtype; bonus bigint;
begin
  select * into d from public.wallet_deposits where id=p_deposit_id for update;
  if not found then return jsonb_build_object('success',false,'reason','DEPOSIT_NOT_FOUND'); end if;
  if d.status='paid' then return jsonb_build_object('success',true,'duplicate',true); end if;
  if d.status <> 'waiting_payment' then return jsonb_build_object('success',false,'reason','INVALID_STATE'); end if;
  bonus := floor(d.amount * 0.05);
  update public.wallet_deposits set status='paid', cashback=bonus, paid_at=coalesce(p_paid_at,now()) where id=d.id;
  insert into public.member_wallets(user_id,balance) values(d.user_id,d.amount+bonus)
  on conflict(user_id) do update set balance=public.member_wallets.balance+excluded.balance, updated_at=now();
  insert into public.wallet_transactions(user_id,deposit_id,type,amount,description) values
    (d.user_id,d.id,'deposit',d.amount,'Deposit JraPay'),
    (d.user_id,d.id,'cashback',bonus,'Cashback deposit 5%');
  return jsonb_build_object('success',true,'duplicate',false,'deposit',d.amount,'cashback',bonus);
end; $$;

alter table public.member_profiles enable row level security;
alter table public.member_wallets enable row level security;
alter table public.wallet_deposits enable row level security;
alter table public.wallet_transactions enable row level security;
drop policy if exists member_profiles_select_own on public.member_profiles;
create policy member_profiles_select_own on public.member_profiles for select to authenticated using (auth.uid()=user_id);
drop policy if exists member_profiles_update_own on public.member_profiles;
create policy member_profiles_update_own on public.member_profiles for update to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
drop policy if exists member_wallets_select_own on public.member_wallets;
create policy member_wallets_select_own on public.member_wallets for select to authenticated using (auth.uid()=user_id);
drop policy if exists wallet_deposits_select_own on public.wallet_deposits;
create policy wallet_deposits_select_own on public.wallet_deposits for select to authenticated using (auth.uid()=user_id);
drop policy if exists wallet_transactions_select_own on public.wallet_transactions;
create policy wallet_transactions_select_own on public.wallet_transactions for select to authenticated using (auth.uid()=user_id);

insert into public.site_settings(setting_key,setting_value) values ('max_kingdom','1940'::jsonb),('member_discount_percent','10'::jsonb),('jrapay_cashback_percent','5'::jsonb),('jrapay_min_deposit','20000'::jsonb) on conflict(setting_key) do update set setting_value=excluded.setting_value;
notify pgrst, 'reload schema';
revoke all on function public.confirm_wallet_deposit(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.confirm_wallet_deposit(uuid, timestamptz) to service_role;

-- Wallet crediting must only be callable by the trusted server webhook.
revoke all on function public.confirm_wallet_deposit(uuid,timestamptz) from public;
revoke all on function public.confirm_wallet_deposit(uuid,timestamptz) from anon, authenticated;
grant execute on function public.confirm_wallet_deposit(uuid,timestamptz) to service_role;


-- >>> SOURCE: 008_jrapay_checkout.sql

-- AJRASTORE: JraPay checkout, atomic wallet debit + normal supplier queue.
-- Run after 005_master_system_upgrade.sql and 006_member_jrapay.sql.
alter table public.transactions add column if not exists payment_method text not null default 'qris';
do $$ begin
  alter table public.transactions add constraint transactions_payment_method_check check (payment_method in ('qris','jrapay')) not valid;
exception when duplicate_object then null; end $$;
alter table public.wallet_transactions add column if not exists transaction_id uuid references public.transactions(id) on delete set null;
create unique index if not exists wallet_transactions_purchase_transaction_uidx on public.wallet_transactions(transaction_id) where transaction_id is not null and type = 'purchase';

create or replace function public.pay_order_with_jrapay(p_user_id uuid, p_transaction_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tx public.transactions%rowtype;
  wallet public.member_wallets%rowtype;
  existing_ledger public.wallet_transactions%rowtype;
  confirm_result jsonb;
  new_balance bigint;
begin
  select * into tx from public.transactions where id = p_transaction_id for update;
  if not found then return jsonb_build_object('success',false,'reason','TRANSACTION_NOT_FOUND'); end if;
  if tx.member_id is distinct from p_user_id then return jsonb_build_object('success',false,'reason','NOT_TRANSACTION_OWNER'); end if;
  if tx.payment_method <> 'jrapay' then return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_METHOD'); end if;
  select * into existing_ledger from public.wallet_transactions where transaction_id = tx.id and type = 'purchase' limit 1;
  if found then
    select balance into new_balance from public.member_wallets where user_id = p_user_id;
    return jsonb_build_object('success',true,'duplicate',true,'balance',coalesce(new_balance,0));
  end if;
  if tx.payment_status <> 'waiting_payment' then return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_STATE','payment_status',tx.payment_status); end if;
  select * into wallet from public.member_wallets where user_id = p_user_id for update;
  if not found then
    insert into public.member_wallets(user_id,balance) values(p_user_id,0) on conflict(user_id) do nothing;
    select * into wallet from public.member_wallets where user_id = p_user_id for update;
  end if;
  if wallet.balance < tx.total then return jsonb_build_object('success',false,'reason','INSUFFICIENT_BALANCE','balance',wallet.balance,'required',tx.total); end if;
  update public.member_wallets set balance = balance - tx.total, updated_at = now() where user_id = p_user_id returning balance into new_balance;
  insert into public.wallet_transactions(user_id,transaction_id,type,amount,description) values(p_user_id,tx.id,'purchase',-tx.total,'Pembayaran pesanan ' || tx.order_number);
  confirm_result := public.confirm_transaction_paid(tx.id, now(), 'jrapay', null);
  if coalesce((confirm_result->>'success')::boolean,false) is not true then raise exception 'Gagal mengonfirmasi transaksi JraPay: %', confirm_result; end if;
  return jsonb_build_object('success',true,'duplicate',false,'balance',new_balance,'transaction_id',tx.id,'queued_jobs',coalesce((confirm_result->>'queued_jobs')::integer,0));
end; $$;
revoke all on function public.pay_order_with_jrapay(uuid,uuid) from public, anon, authenticated;
grant execute on function public.pay_order_with_jrapay(uuid,uuid) to service_role;
notify pgrst, 'reload schema';


-- >>> SOURCE: 008_unified_ajrastore.sql

-- AJRASTORE unified migration (run against the EXISTING production Supabase project).
-- This migration is additive. It does not drop or truncate existing business data.

create table if not exists public.giveaway_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null,
  participant_name text not null,
  whatsapp text not null,
  created_at timestamptz not null default now()
);
create index if not exists giveaway_tickets_created_at_idx on public.giveaway_tickets(created_at desc);
create index if not exists giveaway_tickets_ticket_number_idx on public.giveaway_tickets(ticket_number);
alter table public.giveaway_tickets enable row level security;
-- No anon policies: public access is only through the server API; admin writes require signed admin session.

create table if not exists public.supplier_api_submissions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  status text not null default 'submitting' check (status in ('submitting','submitted','failed')),
  supplier_order_id text,
  response jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);
create index if not exists supplier_api_submissions_status_idx on public.supplier_api_submissions(status, created_at desc);
alter table public.supplier_api_submissions enable row level security;

-- Stop creating legacy supplier_jobs on payment confirmation. The application now
-- submits paid orders directly to JualanRSS API after the payment is confirmed.
create or replace function public.confirm_transaction_paid(
  p_transaction_id uuid,
  p_paid_at timestamptz default now(),
  p_source text default 'webhook',
  p_admin_email text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare tx public.transactions%rowtype; changed_count integer := 0;
begin
  select * into tx from public.transactions where id = p_transaction_id for update;
  if not found then return jsonb_build_object('success', false, 'reason', 'TRANSACTION_NOT_FOUND'); end if;
  if tx.payment_status = 'paid' then return jsonb_build_object('success', true, 'duplicate', true, 'transaction_id', tx.id); end if;
  if tx.payment_status <> 'waiting_payment' then return jsonb_build_object('success', false, 'reason', 'INVALID_PAYMENT_STATE', 'payment_status', tx.payment_status); end if;
  update public.transactions set payment_status = 'paid', paid_at = coalesce(p_paid_at, now()) where id = tx.id;
  update public.orders set delivery_status = 'queued' where transaction_id = tx.id and delivery_status = 'waiting_payment';
  get diagnostics changed_count = row_count;
  insert into public.admin_audit_logs(admin_email, action, target_type, target_id, details)
  values (p_admin_email, 'payment_marked_paid', 'transaction', tx.id::text,
          jsonb_build_object('source', p_source, 'supplier', 'jualanrss_api', 'orders_queued', changed_count));
  return jsonb_build_object('success', true, 'duplicate', false, 'transaction_id', tx.id, 'orders_queued', changed_count);
end; $$;

revoke all on function public.confirm_transaction_paid(uuid,timestamptz,text,text) from public;
grant execute on function public.confirm_transaction_paid(uuid,timestamptz,text,text) to service_role;

create or replace function public.get_giveaway_stats()
returns table(total_tickets bigint, total_participants bigint)
language sql stable security definer set search_path = public as $$
  select count(*)::bigint,
         count(distinct lower(trim(participant_name)) || '|' || regexp_replace(whatsapp, '\D', '', 'g'))::bigint
  from public.giveaway_tickets;
$$;
revoke all on function public.get_giveaway_stats() from public;
grant execute on function public.get_giveaway_stats() to service_role;
