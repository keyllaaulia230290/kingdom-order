-- AJRASTORE production repair: restore the audit table used by RSS payment RPCs.
-- Safe to run repeatedly; does not alter existing transaction or wallet records.
begin;

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_email text,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_at_idx
  on public.admin_audit_logs(created_at desc);

alter table public.admin_audit_logs enable row level security;

grant usage on schema public to service_role;
grant all privileges on table public.admin_audit_logs to service_role;

notify pgrst, 'reload schema';

commit;
