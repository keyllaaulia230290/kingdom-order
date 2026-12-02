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
