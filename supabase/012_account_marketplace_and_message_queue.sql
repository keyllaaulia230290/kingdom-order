-- AJRASTORE account marketplace + generic WhatsApp delivery queue.
-- Safe additive migration: does not alter existing member or order rows.
create table if not exists public.account_listings (
  id uuid primary key default gen_random_uuid(),
  account_code text not null unique,
  title text not null,
  price bigint not null check (price >= 0),
  max_kingdom integer,
  born_kingdom integer,
  description text not null default '',
  image_urls text[] not null default '{}',
  status text not null default 'available' check (status in ('available','sold')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sold_at timestamptz
);
create index if not exists account_listings_status_created_idx on public.account_listings(status, created_at desc);
create index if not exists account_listings_price_idx on public.account_listings(price);
create index if not exists account_listings_max_kd_idx on public.account_listings(max_kingdom);
create index if not exists account_listings_born_kd_idx on public.account_listings(born_kingdom);

create table if not exists public.account_sold_gallery (
  id uuid primary key default gen_random_uuid(),
  image_url text not null,
  storage_path text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.whatsapp_message_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient text not null,
  message text not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  attempt_count integer not null default 0,
  last_error text,
  available_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index if not exists whatsapp_message_outbox_pending_idx on public.whatsapp_message_outbox(status, created_at);

alter table public.account_listings enable row level security;
alter table public.account_sold_gallery enable row level security;
alter table public.whatsapp_message_outbox enable row level security;
-- Public read-only marketplace; all writes use server-side service role + admin session.
drop policy if exists account_listings_public_read on public.account_listings;
create policy account_listings_public_read on public.account_listings for select to anon, authenticated using (true);
drop policy if exists account_sold_gallery_public_read on public.account_sold_gallery;
create policy account_sold_gallery_public_read on public.account_sold_gallery for select to anon, authenticated using (true);
grant select on public.account_listings, public.account_sold_gallery to anon, authenticated;
grant all on public.account_listings, public.account_sold_gallery, public.whatsapp_message_outbox to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('account-marketplace','account-marketplace',true,10485760,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=true, file_size_limit=10485760, allowed_mime_types=array['image/jpeg','image/png','image/webp'];

create table if not exists public.whatsapp_worker_state (
  id text primary key default 'main' check (id='main'),
  status text not null default 'CLOSED',
  qr_data_url text,
  connected_phone text,
  updated_at timestamptz not null default now()
);
create table if not exists public.whatsapp_worker_commands (
  id uuid primary key default gen_random_uuid(),
  command text not null check (command in ('start')),
  state text not null default 'pending' check (state in ('pending','processing','done','failed')),
  last_error text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists whatsapp_worker_commands_pending_idx on public.whatsapp_worker_commands(state,created_at);
alter table public.whatsapp_worker_state enable row level security;
alter table public.whatsapp_worker_commands enable row level security;
grant all on public.whatsapp_worker_state, public.whatsapp_worker_commands to service_role;
