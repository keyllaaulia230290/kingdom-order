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
