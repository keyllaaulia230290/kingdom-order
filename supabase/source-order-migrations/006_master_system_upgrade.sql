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
