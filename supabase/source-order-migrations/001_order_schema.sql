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
