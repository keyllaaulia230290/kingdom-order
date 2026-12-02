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
