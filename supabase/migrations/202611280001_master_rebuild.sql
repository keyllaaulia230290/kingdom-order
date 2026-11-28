-- AJRASTORE Master Rebuild: additive migration only. No existing table/data is dropped.
create extension if not exists pgcrypto;

create table if not exists public.site_banners (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  image_url text not null,
  target_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_promotions (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  image_url text not null,
  target_url text,
  is_active boolean not null default false,
  show_on_first_visit boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.product_catalog (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  category text not null,
  description text not null default '',
  image_url text,
  price_label text not null default '',
  is_active boolean not null default true,
  is_coming_soon boolean not null default false,
  sort_order integer not null default 0,
  checkout_type text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  storage_path text not null unique,
  public_url text not null,
  media_type text not null default 'image',
  alt_text text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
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
  amount bigint not null check (amount > 0),
  transaction_id text not null unique,
  payment_status text not null default 'pending' check (payment_status in ('pending','paid','expired','failed')),
  work_status text not null default 'PENDING' check (work_status in ('PENDING','PREPARE','PROCESSING','COMPLETED')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists manual_orders_created_at_idx on public.manual_orders(created_at desc);
create index if not exists manual_orders_payment_status_idx on public.manual_orders(payment_status);
create index if not exists manual_orders_work_status_idx on public.manual_orders(work_status);
create index if not exists manual_orders_product_slug_idx on public.manual_orders(product_slug);

create table if not exists public.manual_order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.manual_orders(id) on delete cascade,
  old_status text,
  new_status text not null,
  changed_at timestamptz not null default now(),
  changed_by text
);

create or replace function public.log_manual_order_status_change()
returns trigger language plpgsql as $$
begin
  if new.work_status is distinct from old.work_status then
    insert into public.manual_order_status_history(order_id, old_status, new_status)
    values (new.id, old.work_status, new.work_status);
    new.updated_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists manual_order_status_audit on public.manual_orders;
create trigger manual_order_status_audit before update on public.manual_orders
for each row execute function public.log_manual_order_status_change();

alter table public.site_banners enable row level security;
alter table public.site_promotions enable row level security;
alter table public.product_catalog enable row level security;
alter table public.media_assets enable row level security;
alter table public.manual_orders enable row level security;
alter table public.manual_order_status_history enable row level security;

drop policy if exists "public can read active banners" on public.site_banners;
create policy "public can read active banners" on public.site_banners for select using (is_active = true);
drop policy if exists "public can read active promotion" on public.site_promotions;
create policy "public can read active promotion" on public.site_promotions for select using (is_active = true);
drop policy if exists "public can read active products" on public.product_catalog;
create policy "public can read active products" on public.product_catalog for select using (is_active = true);
drop policy if exists "public can read active media" on public.media_assets;
create policy "public can read active media" on public.media_assets for select using (is_active = true);

-- Manual orders and status history are server-only. Use SUPABASE_SERVICE_ROLE_KEY in server routes.
-- Admin write policies are intentionally not opened to anon until an admin authentication method is configured.

insert into public.product_catalog(slug,name,category,description,image_url,price_label,is_active,is_coming_soon,sort_order,checkout_type)
values
('rss-otomatis-24-jam','RSS OTOMATIS 24 JAM','RSS','Pemesanan RSS otomatis melalui layanan order AJRASTORE.','/art-order.jpg','Lihat harga',true,false,1,null),
('rss-manual','RSS MANUAL','RSS','Pemesanan RSS manual dengan input lokasi dan pilihan paket.','/art-order.jpg','Mulai Rp5.000',true,false,2,'rss-manual'),
('gems-gift-items','GEMS BY GIFT ITEMS','GEMS','Produk Gems melalui Gift Items.','/art-stock.jpg','Coming Soon',true,true,3,null),
('bot-bank-farm','BOT BANK / FARM','BOT','Layanan bot Bank/Farm dengan konfigurasi akun.','/art-bot.jpg','Mulai Rp25.000',true,false,4,null),
('bot-help','BOT HELP','BOT','Otomatisasi bantuan guild dan fitur pendukung.','/art-bot.jpg','Mulai Rp75.000',true,false,5,'bot-help'),
('full-prison-manual','FULL PRISON — ATTACK MANUAL','FULL PRISON','Jasa Full In Penjara sesuai target pelanggan agar Altar tetap aktif.','/art-check.jpg','Rp1.000 / kepala',true,false,6,'prison-manual'),
('full-prison-auto','FULL PRISON — AUTO ATTACK','FULL PRISON','Layanan Auto Attack akan tersedia pada pembaruan berikutnya.','/art-check.jpg','Coming Soon',true,true,7,null),
('gb-kills-manual','GB KILLS — ATTACK SENDIRI','JASA GB KILLS','Jasa menambah kills secara instan tanpa harus mencari musuh.','/art-hero.jpg','Rp5.000 / 100M',true,false,8,'kills-manual'),
('gb-kills-auto','GB KILLS — ATTACK OTOMATIS','JASA GB KILLS','Layanan Attack Otomatis akan tersedia pada pembaruan berikutnya.','/art-hero.jpg','Coming Soon',true,true,9,null)
on conflict (slug) do nothing;

-- Private administration media bucket. Server routes use service-role credentials.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ajra-media','ajra-media',true,10485760,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do nothing;

create table if not exists public.promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('percent','fixed')),
  discount_value numeric(12,2) not null check (discount_value > 0),
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  max_uses integer,
  used_count integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.promo_codes enable row level security;
-- Promo validation is performed server-side with service-role access only.
alter table public.manual_orders add column if not exists discount_amount bigint not null default 0;
alter table public.manual_orders add column if not exists promo_id uuid references public.promo_codes(id);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('manual-order-uploads','manual-order-uploads',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- Durable notification outbox. Unique event key prevents duplicate sends after repeated polling/status updates.
create table if not exists public.whatsapp_notification_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.manual_orders(id) on delete cascade,
  event_key text not null,
  recipient text not null,
  message text not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique(order_id,event_key)
);
create index if not exists whatsapp_outbox_status_idx on public.whatsapp_notification_outbox(status,created_at);
alter table public.whatsapp_notification_outbox enable row level security;

-- Count a promo redemption exactly once, on the first pending -> paid transition.
create or replace function public.increment_promo_usage_on_paid()
returns trigger language plpgsql as $$
begin
  if old.payment_status = 'pending' and new.payment_status = 'paid' and new.promo_id is not null then
    update public.promo_codes set used_count = used_count + 1 where id = new.promo_id;
  end if;
  return new;
end;
$$;
drop trigger if exists manual_order_promo_usage on public.manual_orders;
create trigger manual_order_promo_usage after update of payment_status on public.manual_orders
for each row execute function public.increment_promo_usage_on_paid();
