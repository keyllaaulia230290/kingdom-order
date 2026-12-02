-- AJRASTORE RSS schema alignment + JraPay RPCs
-- Run this on the MAIN Supabase project after the RSS tables have been migrated.
-- This script does not move, delete, or overwrite existing rows.

begin;

-- The application accesses RSS data through the exposed `rss` schema.
grant usage on schema rss to service_role, authenticated;
grant all privileges on all tables in schema rss to service_role;
grant all privileges on all sequences in schema rss to service_role;

-- Bring the RSS supplier support tables/columns up to the application version.
alter table rss.supplier_jobs add column if not exists attempt_count integer not null default 0;
alter table rss.supplier_jobs add column if not exists available_at timestamptz not null default now();
alter table rss.supplier_jobs add column if not exists started_at timestamptz;
create index if not exists rss_supplier_jobs_claim_idx on rss.supplier_jobs(state, available_at, created_at);

create table if not exists rss.supplier_api_submissions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references rss.orders(id) on delete cascade,
  status text not null default 'submitting' check (status in ('submitting','submitted','failed')),
  supplier_order_id text,
  response jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  submitted_at timestamptz
);
create index if not exists rss_supplier_api_submissions_status_idx
  on rss.supplier_api_submissions(status, created_at desc);

create table if not exists rss.whatsapp_event_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references rss.orders(id) on delete cascade,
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
create index if not exists rss_whatsapp_event_outbox_state_idx
  on rss.whatsapp_event_outbox(state, created_at);

-- Ensure the ledger can safely record one purchase debit per transaction.
alter table rss.transactions
  add column if not exists payment_method text not null default 'qris';

do $$ begin
  alter table rss.transactions
    add constraint rss_transactions_payment_method_check
    check (payment_method in ('qris','jrapay')) not valid;
exception when duplicate_object then null;
end $$;

alter table rss.wallet_transactions
  add column if not exists transaction_id uuid;

create unique index if not exists rss_wallet_transactions_purchase_transaction_uidx
  on rss.wallet_transactions(transaction_id)
  where transaction_id is not null and type = 'purchase';

-- Rebuild only RSS-internal foreign keys that may still point at the old public tables.
do $$
declare
  item record;
  source_oid oid;
  source_attnum smallint;
  target_oid oid;
  fk record;
  constraint_name text;
begin
  for item in
    select * from (values
      ('orders','transaction_id','transactions','cascade'),
      ('transactions','customer_id','customers','set null'),
      ('wallet_transactions','transaction_id','transactions','set null'),
      ('wallet_transactions','deposit_id','wallet_deposits','set null'),
      ('payment_logs','transaction_id','transactions','set null'),
      ('whatsapp_event_outbox','order_id','orders','cascade'),
      ('supplier_jobs','order_id','orders','cascade')
    ) as refs(source_table, source_column, target_table, delete_action)
  loop
    source_oid := to_regclass('rss.' || item.source_table);
    target_oid := to_regclass('rss.' || item.target_table);
    if source_oid is null or target_oid is null then continue; end if;
    select attnum into source_attnum
      from pg_attribute
      where attrelid = source_oid and attname = item.source_column and not attisdropped;
    if source_attnum is null then continue; end if;

    for fk in
      select c.conname, c.confrelid
      from pg_constraint c
      where c.conrelid = source_oid
        and c.contype = 'f'
        and source_attnum = any(c.conkey)
    loop
      if fk.confrelid <> target_oid then
        execute format('alter table %s drop constraint %I', source_oid::regclass, fk.conname);
      end if;
    end loop;

    if not exists (
      select 1 from pg_constraint c
      where c.conrelid = source_oid
        and c.contype = 'f'
        and c.confrelid = target_oid
        and source_attnum = any(c.conkey)
    ) then
      constraint_name := 'rss_' || item.source_table || '_' || item.source_column || '_fkey';
      execute format('alter table %s add constraint %I foreign key (%I) references rss.%I(id) on delete %s',
        source_oid::regclass, constraint_name, item.source_column, item.target_table, item.delete_action);
    end if;
  end loop;
end $$;

-- Atomic payment confirmation. Supplier API submission is performed by the app
-- only after this RPC succeeds; do not create a second legacy supplier job here.
create or replace function rss.confirm_transaction_paid(
  p_transaction_id uuid,
  p_paid_at timestamptz default now(),
  p_source text default 'webhook',
  p_admin_email text default null
) returns jsonb
language plpgsql
security definer
set search_path = rss, public, pg_temp
as $$
declare
  tx rss.transactions%rowtype;
  changed_count integer := 0;
begin
  select * into tx
  from rss.transactions
  where id = p_transaction_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'reason', 'TRANSACTION_NOT_FOUND');
  end if;

  if tx.payment_status = 'paid' then
    return jsonb_build_object('success', true, 'duplicate', true, 'transaction_id', tx.id);
  end if;

  if tx.payment_status <> 'waiting_payment' then
    return jsonb_build_object('success', false, 'reason', 'INVALID_PAYMENT_STATE', 'payment_status', tx.payment_status);
  end if;

  update rss.transactions
  set payment_status = 'paid', paid_at = coalesce(p_paid_at, now())
  where id = tx.id;

  update rss.orders
  set delivery_status = 'queued'
  where transaction_id = tx.id
    and delivery_status = 'waiting_payment';
  get diagnostics changed_count = row_count;

  -- Admin audit remains in public because it belongs to the main admin system.
  insert into public.admin_audit_logs(admin_email, action, target_type, target_id, details)
  values (
    p_admin_email,
    'payment_marked_paid',
    'rss_transaction',
    tx.id::text,
    jsonb_build_object('source', p_source, 'supplier', 'jualanrss_api', 'orders_queued', changed_count)
  );

  return jsonb_build_object(
    'success', true,
    'duplicate', false,
    'transaction_id', tx.id,
    'orders_queued', changed_count
  );
end;
$$;

-- JraPay debit + purchase ledger + payment confirmation are one transaction.
create or replace function rss.pay_order_with_jrapay(
  p_user_id uuid,
  p_transaction_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = rss, public, pg_temp
as $$
declare
  tx rss.transactions%rowtype;
  wallet rss.member_wallets%rowtype;
  existing_ledger rss.wallet_transactions%rowtype;
  confirm_result jsonb;
  new_balance bigint;
begin
  select * into tx
  from rss.transactions
  where id = p_transaction_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'reason', 'TRANSACTION_NOT_FOUND');
  end if;
  if tx.member_id is distinct from p_user_id then
    return jsonb_build_object('success', false, 'reason', 'NOT_TRANSACTION_OWNER');
  end if;
  if tx.payment_method <> 'jrapay' then
    return jsonb_build_object('success', false, 'reason', 'INVALID_PAYMENT_METHOD');
  end if;

  select * into existing_ledger
  from rss.wallet_transactions
  where transaction_id = tx.id and type = 'purchase'
  limit 1;

  if found then
    select balance into new_balance
    from rss.member_wallets
    where user_id = p_user_id;
    return jsonb_build_object('success', true, 'duplicate', true, 'balance', coalesce(new_balance, 0));
  end if;

  if tx.payment_status <> 'waiting_payment' then
    return jsonb_build_object('success', false, 'reason', 'INVALID_PAYMENT_STATE', 'payment_status', tx.payment_status);
  end if;

  select * into wallet
  from rss.member_wallets
  where user_id = p_user_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'reason', 'WALLET_NOT_FOUND');
  end if;

  if wallet.balance < tx.total then
    return jsonb_build_object(
      'success', false,
      'reason', 'INSUFFICIENT_BALANCE',
      'balance', wallet.balance,
      'required', tx.total
    );
  end if;

  update rss.member_wallets
  set balance = balance - tx.total,
      updated_at = now()
  where user_id = p_user_id
  returning balance into new_balance;

  insert into rss.wallet_transactions(user_id, transaction_id, type, amount, description)
  values (p_user_id, tx.id, 'purchase', -tx.total, 'Pembayaran pesanan ' || tx.order_number);

  confirm_result := rss.confirm_transaction_paid(tx.id, now(), 'jrapay', null);
  if coalesce((confirm_result->>'success')::boolean, false) is not true then
    raise exception 'Gagal mengonfirmasi transaksi JraPay: %', confirm_result;
  end if;

  return jsonb_build_object(
    'success', true,
    'duplicate', false,
    'balance', new_balance,
    'transaction_id', tx.id,
    'orders_queued', coalesce((confirm_result->>'orders_queued')::integer, 0)
  );
end;
$$;

-- Idempotent deposit credit and 5% cashback.
create or replace function rss.confirm_wallet_deposit(
  p_deposit_id uuid,
  p_paid_at timestamptz default now()
) returns jsonb
language plpgsql
security definer
set search_path = rss, public, pg_temp
as $$
declare
  d rss.wallet_deposits%rowtype;
  bonus bigint;
begin
  select * into d from rss.wallet_deposits where id = p_deposit_id for update;
  if not found then return jsonb_build_object('success', false, 'reason', 'DEPOSIT_NOT_FOUND'); end if;
  if d.status = 'paid' then return jsonb_build_object('success', true, 'duplicate', true); end if;
  if d.status <> 'waiting_payment' then return jsonb_build_object('success', false, 'reason', 'INVALID_STATE'); end if;

  bonus := floor(d.amount * 0.05);
  update rss.wallet_deposits
  set status = 'paid', cashback = bonus, paid_at = coalesce(p_paid_at, now())
  where id = d.id;

  update rss.member_wallets
  set balance = balance + d.amount + bonus, updated_at = now()
  where user_id = d.user_id;
  if not found then
    insert into rss.member_wallets(user_id, balance) values (d.user_id, d.amount + bonus);
  end if;

  insert into rss.wallet_transactions(user_id, deposit_id, type, amount, description)
  values
    (d.user_id, d.id, 'deposit', d.amount, 'Deposit JraPay'),
    (d.user_id, d.id, 'cashback', bonus, 'Cashback deposit 5%');

  return jsonb_build_object('success', true, 'duplicate', false, 'deposit', d.amount, 'cashback', bonus);
end;
$$;

-- Admin payment status operation for RSS transactions.
create or replace function rss.admin_set_payment_status(
  p_transaction_id uuid,
  p_status text,
  p_admin_email text
) returns jsonb
language plpgsql
security definer
set search_path = rss, public, pg_temp
as $$
declare tx rss.transactions%rowtype;
begin
  if p_status not in ('paid', 'failed', 'expired') then
    return jsonb_build_object('success', false, 'reason', 'INVALID_STATUS');
  end if;
  select * into tx from rss.transactions where id = p_transaction_id for update;
  if not found then return jsonb_build_object('success', false, 'reason', 'NOT_FOUND'); end if;
  if p_status = 'paid' then
    return rss.confirm_transaction_paid(p_transaction_id, now(), 'admin_manual', p_admin_email);
  end if;
  if tx.payment_status <> 'waiting_payment' then
    return jsonb_build_object('success', false, 'reason', 'TRANSACTION_NOT_WAITING');
  end if;
  update rss.transactions set payment_status = p_status where id = p_transaction_id;
  insert into public.admin_audit_logs(admin_email, action, target_type, target_id, details)
  values (p_admin_email, 'payment_status_changed', 'rss_transaction', p_transaction_id::text, jsonb_build_object('status', p_status));
  return jsonb_build_object('success', true, 'payment_status', p_status);
end;
$$;

-- Admin delivery status operation for RSS orders.
create or replace function rss.admin_set_delivery_status(
  p_order_id uuid,
  p_status text,
  p_admin_email text
) returns jsonb
language plpgsql
security definer
set search_path = rss, public, pg_temp
as $$
declare
  o rss.orders%rowtype;
  payment_state text;
begin
  if p_status not in ('queued','processing','submitted','manual_review','cancelled') then
    return jsonb_build_object('success', false, 'reason', 'INVALID_STATUS');
  end if;
  select * into o from rss.orders where id = p_order_id for update;
  if not found then return jsonb_build_object('success', false, 'reason', 'ORDER_NOT_FOUND'); end if;
  select payment_status into payment_state from rss.transactions where id = o.transaction_id;

  if p_status = 'queued' then
    if payment_state <> 'paid' then return jsonb_build_object('success', false, 'reason', 'PAYMENT_NOT_PAID'); end if;
    if o.supplier_order_id is not null or o.supplier_attempted_at is not null or o.supplier_status in ('SUBMITTING','SUBMITTED') then
      return jsonb_build_object('success', false, 'reason', 'SUBMISSION_ALREADY_ATTEMPTED');
    end if;
    update rss.orders set delivery_status = 'queued', supplier_status = 'QUEUED', supplier_error = null where id = o.id;
    insert into rss.supplier_jobs(order_id, state, available_at, error_message, finished_at)
    values (o.id, 'QUEUED', now(), null, null)
    on conflict (order_id) do update
      set state = 'QUEUED', available_at = now(), error_message = null,
          finished_at = null, locked_at = null, updated_at = now();
  else
    update rss.orders set delivery_status = p_status, supplier_status = upper(p_status) where id = o.id;
    if p_status in ('cancelled','manual_review') then
      update rss.supplier_jobs
      set state = case when p_status = 'cancelled' then 'CANCELLED' else 'MANUAL_REVIEW' end,
          updated_at = now(), error_message = coalesce(error_message, 'Status diubah admin')
      where order_id = o.id and state in ('QUEUED','PROCESSING');
    end if;
  end if;

  insert into public.admin_audit_logs(admin_email, action, target_type, target_id, details)
  values (p_admin_email, 'delivery_status_changed', 'rss_order', o.id::text, jsonb_build_object('status', p_status));
  return jsonb_build_object('success', true, 'delivery_status', p_status);
end;
$$;

-- New Auth registrations must create their member records in RSS, not public.
create or replace function public.create_member_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = rss, public, pg_temp
as $$
begin
  insert into rss.member_profiles(user_id, display_name, whatsapp)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name',''), coalesce(new.raw_user_meta_data->>'whatsapp',''))
  on conflict (user_id) do nothing;
  insert into rss.member_wallets(user_id, balance)
  values (new.id, 0)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_member on auth.users;
create trigger on_auth_user_created_member
after insert on auth.users
for each row execute function public.create_member_for_auth_user();

revoke all on function rss.confirm_transaction_paid(uuid,timestamptz,text,text) from public, anon, authenticated;
revoke all on function rss.pay_order_with_jrapay(uuid,uuid) from public, anon, authenticated;
revoke all on function rss.confirm_wallet_deposit(uuid,timestamptz) from public, anon, authenticated;
revoke all on function rss.admin_set_payment_status(uuid,text,text) from public, anon, authenticated;
revoke all on function rss.admin_set_delivery_status(uuid,text,text) from public, anon, authenticated;
grant execute on function rss.confirm_transaction_paid(uuid,timestamptz,text,text) to service_role;
grant execute on function rss.pay_order_with_jrapay(uuid,uuid) to service_role;
grant execute on function rss.confirm_wallet_deposit(uuid,timestamptz) to service_role;
grant execute on function rss.admin_set_payment_status(uuid,text,text) to service_role;
grant execute on function rss.admin_set_delivery_status(uuid,text,text) to service_role;

commit;

notify pgrst, 'reload schema';
