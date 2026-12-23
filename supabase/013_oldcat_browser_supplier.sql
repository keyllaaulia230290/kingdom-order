-- OldCat voucher supplier and independent Playwright worker support.
-- Additive migration: existing orders remain assigned to JualanRSS by default.
begin;

alter table rss.orders
  add column if not exists supplier text not null default 'jualanrss';

do $$ begin
  alter table rss.orders add constraint rss_orders_supplier_check
    check (supplier in ('jualanrss','oldcat'));
exception when duplicate_object then null;
end $$;

create table if not exists rss.supplier_settings (
  supplier text primary key check (supplier in ('jualanrss','oldcat')),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into rss.supplier_settings(supplier,is_active) values
  ('jualanrss',true),('oldcat',true)
on conflict (supplier) do nothing;

create table if not exists rss.oldcat_vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(trim(code)) > 0),
  product_code text not null,
  status text not null default 'unused' check (status in ('unused','used')),
  reserved_order_id uuid unique references rss.orders(id) on delete set null,
  reserved_at timestamptz,
  used_order_id uuid unique references rss.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
create index if not exists rss_oldcat_vouchers_stock_idx
  on rss.oldcat_vouchers(product_code,created_at)
  where status='unused' and reserved_order_id is null;
create index if not exists rss_oldcat_vouchers_history_idx
  on rss.oldcat_vouchers(created_at desc);

create table if not exists rss.oldcat_worker_status (
  id integer primary key default 1 check (id=1),
  instance_id uuid,
  is_running boolean not null default false,
  chromium_status text not null default 'stopped'
    check (chromium_status in ('stopped','launching','running','closed')),
  current_order_id uuid references rss.orders(id) on delete set null,
  last_seen_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into rss.oldcat_worker_status(id) values (1) on conflict (id) do nothing;

create table if not exists rss.oldcat_worker_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  level text not null check (level in ('INFO','SUCCESS','ERROR')),
  message text not null,
  order_id uuid references rss.orders(id) on delete set null,
  supplier_order_code text
);
create index if not exists rss_oldcat_worker_logs_created_idx
  on rss.oldcat_worker_logs(created_at desc);
create index if not exists rss_oldcat_worker_logs_order_idx
  on rss.oldcat_worker_logs(order_id,created_at desc);

alter table rss.supplier_settings enable row level security;
alter table rss.oldcat_vouchers enable row level security;
alter table rss.oldcat_worker_status enable row level security;
alter table rss.oldcat_worker_logs enable row level security;
grant all privileges on table rss.supplier_settings,rss.oldcat_vouchers,
  rss.oldcat_worker_status,rss.oldcat_worker_logs to service_role;

-- Reserve one matching voucher and one paid order in the same transaction.
-- The status stays unused until OldCat confirms and returns its Order Code.
create or replace function rss.start_oldcat_worker(p_instance_id uuid)
returns boolean language plpgsql security definer
set search_path = rss,public,pg_temp as $$
declare changed integer;
begin
  insert into rss.oldcat_worker_status(id,instance_id,is_running,chromium_status,last_seen_at,updated_at)
  values(1,p_instance_id,true,'stopped',now(),now())
  on conflict(id) do update set instance_id=excluded.instance_id,is_running=true,
    chromium_status='stopped',current_order_id=null,last_seen_at=now(),updated_at=now()
  where not rss.oldcat_worker_status.is_running
     or rss.oldcat_worker_status.last_seen_at < now()-interval '45 seconds';
  get diagnostics changed = row_count;
  return changed=1;
end; $$;

create or replace function rss.claim_oldcat_order(p_instance_id uuid)
returns jsonb language plpgsql security definer
set search_path = rss,public,pg_temp as $$
declare worker rss.oldcat_worker_status%rowtype; v_order rss.orders%rowtype; v rss.oldcat_vouchers%rowtype; waiting_message text;
begin
  select * into worker from rss.oldcat_worker_status
   where id=1 and instance_id=p_instance_id and is_running and current_order_id is null
   for update;
  if not found then return jsonb_build_object('success',false,'reason','WORKER_BUSY_OR_STOPPED'); end if;
  if not exists(select 1 from rss.supplier_settings where supplier='oldcat' and is_active) then
    return jsonb_build_object('success',false,'reason','SUPPLIER_DISABLED');
  end if;
  select ord.* into v_order from rss.orders ord
  join rss.transactions t on t.id=ord.transaction_id
  where ord.supplier='oldcat' and ord.delivery_status='queued' and t.payment_status='paid'
    and exists(select 1 from rss.oldcat_vouchers available
      where available.product_code=ord.product_code and available.status='unused' and available.reserved_order_id is null)
  order by ord.created_at
  limit 1 for update of ord skip locked;
  if not found then
    select ord.* into v_order from rss.orders ord
    join rss.transactions t on t.id=ord.transaction_id
    where ord.supplier='oldcat' and ord.delivery_status='queued' and t.payment_status='paid'
      and not exists(select 1 from rss.oldcat_vouchers available
        where available.product_code=ord.product_code and available.status='unused' and available.reserved_order_id is null)
    order by ord.created_at
    limit 1 for update of ord skip locked;
    if found then
      waiting_message := 'Menunggu voucher OldCat paket ' || v_order.product_code || '.';
      if v_order.supplier_error is distinct from waiting_message then
        update rss.orders set supplier_error=waiting_message where id=v_order.id;
        insert into rss.oldcat_worker_logs(level,message,order_id)
          values('INFO',waiting_message,v_order.id);
      end if;
      return jsonb_build_object('success',false,'reason','NO_MATCHING_VOUCHER','order_id',v_order.id);
    end if;
    return jsonb_build_object('success',false,'reason','NO_ORDER');
  end if;
  select * into v from rss.oldcat_vouchers
   where product_code=v_order.product_code and status='unused' and reserved_order_id is null
   order by created_at,id limit 1 for update skip locked;
  if not found then return jsonb_build_object('success',false,'reason','NO_MATCHING_VOUCHER','order_id',v_order.id); end if;

  update rss.oldcat_vouchers set reserved_order_id=v_order.id,reserved_at=now() where id=v.id;
  update rss.orders set delivery_status='processing',supplier_status='PROCESSING',supplier_error=null where id=v_order.id;
  update rss.oldcat_worker_status set current_order_id=v_order.id,last_seen_at=now(),updated_at=now()
   where id=1 and instance_id=p_instance_id;
  return jsonb_build_object('success',true,'order',jsonb_build_object(
    'id',v_order.id,'product_code',v_order.product_code,'player_name',v_order.player_name,'guild',v_order.guild,
    'kingdom',v_order.kingdom,'x',v_order.x,'y',v_order.y,'transaction_id',v_order.transaction_id,
    'voucher_id',v.id,'voucher_code',v.code));
end; $$;

create or replace function rss.begin_oldcat_placement(p_order_id uuid,p_instance_id uuid)
returns boolean language plpgsql security definer
set search_path = rss,public,pg_temp as $$
declare changed integer;
begin
  update rss.orders set supplier_status='SUBMITTING',supplier_attempted_at=now()
  where id=p_order_id and supplier='oldcat' and delivery_status='processing'
    and supplier_status='PROCESSING' and supplier_order_id is null
    and exists(select 1 from rss.oldcat_worker_status where id=1 and instance_id=p_instance_id and current_order_id=p_order_id);
  get diagnostics changed=row_count;
  return changed=1;
end; $$;

create or replace function rss.complete_oldcat_order(
  p_order_id uuid,p_voucher_id uuid,p_instance_id uuid,p_order_code text
) returns jsonb language plpgsql security definer
set search_path = rss,public,pg_temp as $$
declare o rss.orders%rowtype; v rss.oldcat_vouchers%rowtype;
begin
  if length(trim(coalesce(p_order_code,''))) < 3 then
    return jsonb_build_object('success',false,'reason','ORDER_CODE_REQUIRED');
  end if;
  select * into o from rss.orders where id=p_order_id for update;
  if not found then return jsonb_build_object('success',false,'reason','ORDER_NOT_FOUND'); end if;
  if not exists(select 1 from rss.oldcat_worker_status where id=1 and instance_id=p_instance_id and current_order_id=p_order_id) then
    return jsonb_build_object('success',false,'reason','WORKER_OWNERSHIP_CHANGED');
  end if;
  select * into v from rss.oldcat_vouchers where id=p_voucher_id and reserved_order_id=p_order_id for update;
  if not found then return jsonb_build_object('success',false,'reason','VOUCHER_RESERVATION_MISSING'); end if;
  if o.supplier_order_id is not null then
    return jsonb_build_object('success',o.supplier_order_id=p_order_code,'duplicate',true);
  end if;
  if o.supplier<>'oldcat' or o.delivery_status<>'processing' or o.supplier_status<>'SUBMITTING' then
    return jsonb_build_object('success',false,'reason','ORDER_STATE_CHANGED');
  end if;
  update rss.orders set supplier_order_id=trim(p_order_code),delivery_status='submitted',
    supplier_status='SUBMITTED',supplier_error=null where id=p_order_id;
  update rss.oldcat_vouchers set status='used',used_order_id=p_order_id,used_at=now(),
    reserved_order_id=null,reserved_at=null where id=p_voucher_id;
  update rss.oldcat_worker_status set current_order_id=null,last_seen_at=now(),updated_at=now()
   where id=1 and instance_id=p_instance_id;
  return jsonb_build_object('success',true,'order_code',trim(p_order_code));
end; $$;

create or replace function rss.fail_oldcat_order(
  p_order_id uuid,p_voucher_id uuid,p_instance_id uuid,p_error text,p_release_voucher boolean
) returns jsonb language plpgsql security definer
set search_path = rss,public,pg_temp as $$
declare o rss.orders%rowtype;
begin
  select * into o from rss.orders where id=p_order_id for update;
  if not found then return jsonb_build_object('success',false,'reason','ORDER_NOT_FOUND'); end if;
  if not exists(select 1 from rss.oldcat_worker_status where id=1 and instance_id=p_instance_id and current_order_id=p_order_id) then
    return jsonb_build_object('success',false,'reason','WORKER_OWNERSHIP_CHANGED');
  end if;
  if o.supplier_order_id is not null then return jsonb_build_object('success',false,'reason','ORDER_ALREADY_SUBMITTED'); end if;
  update rss.orders set delivery_status='manual_review',supplier_status='MANUAL_REVIEW',
    supplier_error=left(coalesce(p_error,'OldCat worker gagal.'),1000),
    supplier_attempted_at=case when p_release_voucher then null else supplier_attempted_at end
   where id=p_order_id;
  if p_release_voucher then
    update rss.oldcat_vouchers set reserved_order_id=null,reserved_at=null
     where id=p_voucher_id and reserved_order_id=p_order_id and status='unused';
  end if;
  update rss.oldcat_worker_status set current_order_id=null,last_seen_at=now(),updated_at=now()
   where id=1 and instance_id=p_instance_id;
  return jsonb_build_object('success',true);
end; $$;

create or replace function rss.confirm_transaction_paid(
  p_transaction_id uuid,p_paid_at timestamptz default now(),p_source text default 'webhook',p_admin_email text default null
) returns jsonb language plpgsql security definer
set search_path = rss,public,pg_temp as $$
declare tx rss.transactions%rowtype; changed_count integer := 0;
begin
  select * into tx from rss.transactions where id=p_transaction_id for update;
  if not found then return jsonb_build_object('success',false,'reason','TRANSACTION_NOT_FOUND'); end if;
  if tx.payment_status='paid' then return jsonb_build_object('success',true,'duplicate',true,'transaction_id',tx.id); end if;
  if tx.payment_status<>'waiting_payment' then return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_STATE','payment_status',tx.payment_status); end if;
  update rss.transactions set payment_status='paid',paid_at=coalesce(p_paid_at,now()) where id=tx.id;
  update rss.orders set delivery_status='queued',supplier_status='QUEUED',supplier_error=null
   where transaction_id=tx.id and supplier='oldcat' and delivery_status='waiting_payment';
  with eligible as (
    update rss.orders set delivery_status='queued',supplier_status='QUEUED',supplier_error=null
     where transaction_id=tx.id and supplier='jualanrss' and delivery_status='waiting_payment' returning id
  ), queued as (
    insert into rss.supplier_jobs(order_id,state,available_at,updated_at)
    select id,'QUEUED',now(),now() from eligible on conflict(order_id) do nothing returning id
  ) select count(*) into changed_count from queued;
  insert into public.admin_audit_logs(admin_email,action,target_type,target_id,details)
  values(p_admin_email,'payment_marked_paid','rss_transaction',tx.id::text,
    jsonb_build_object('source',p_source,'supplier','supplier-specific','jualanrss_jobs_queued',changed_count));
  return jsonb_build_object('success',true,'duplicate',false,'transaction_id',tx.id,'orders_queued',changed_count);
end; $$;

revoke all on function rss.start_oldcat_worker(uuid) from public,anon,authenticated;
revoke all on function rss.claim_oldcat_order(uuid) from public,anon,authenticated;
revoke all on function rss.begin_oldcat_placement(uuid,uuid) from public,anon,authenticated;
revoke all on function rss.complete_oldcat_order(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function rss.fail_oldcat_order(uuid,uuid,uuid,text,boolean) from public,anon,authenticated;
revoke all on function rss.confirm_transaction_paid(uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function rss.start_oldcat_worker(uuid) to service_role;
grant execute on function rss.claim_oldcat_order(uuid) to service_role;
grant execute on function rss.begin_oldcat_placement(uuid,uuid) to service_role;
grant execute on function rss.complete_oldcat_order(uuid,uuid,uuid,text) to service_role;
grant execute on function rss.fail_oldcat_order(uuid,uuid,uuid,text,boolean) to service_role;
grant execute on function rss.confirm_transaction_paid(uuid,timestamptz,text,text) to service_role;

commit;
notify pgrst,'reload schema';
