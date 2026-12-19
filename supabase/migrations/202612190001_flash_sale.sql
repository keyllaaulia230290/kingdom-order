-- Additive Flash Sale content and schedule. Existing homepage content stays intact.
create table if not exists public.site_flash_sale_settings (
  id smallint primary key default 1 check (id = 1),
  is_active boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint site_flash_sale_schedule_valid check (starts_at is null or ends_at is null or ends_at > starts_at)
);

create table if not exists public.site_flash_sale_slides (
  id uuid primary key default gen_random_uuid(),
  image_url text not null,
  target_url text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint site_flash_sale_slide_image_not_empty check (length(trim(image_url)) > 0),
  constraint site_flash_sale_slide_target_not_empty check (length(trim(target_url)) > 0)
);

create index if not exists site_flash_sale_slides_active_order_idx
  on public.site_flash_sale_slides (sort_order, created_at desc) where is_active = true;

insert into public.site_flash_sale_settings (id, is_active)
values (1, false) on conflict (id) do nothing;

alter table public.site_flash_sale_settings enable row level security;
alter table public.site_flash_sale_slides enable row level security;
drop policy if exists site_flash_sale_public_settings on public.site_flash_sale_settings;
create policy site_flash_sale_public_settings on public.site_flash_sale_settings for select to anon, authenticated using (true);
drop policy if exists site_flash_sale_public_slides on public.site_flash_sale_slides;
create policy site_flash_sale_public_slides on public.site_flash_sale_slides for select to anon, authenticated using (is_active = true);
grant select on public.site_flash_sale_settings, public.site_flash_sale_slides to anon, authenticated;
grant all on public.site_flash_sale_settings, public.site_flash_sale_slides to service_role;
