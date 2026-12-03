-- AJRASTORE: JualanRSS redeem-code supplier + Playwright worker (RSS schema)
-- Additive migration. Run on the MAIN Supabase project after RSS migrations.
begin;

grant usage on schema rss to service_role;
grant all privileges on all tables in schema rss to service_role;
grant all privileges on all sequences in schema rss to service_role;

create table if not exists rss.supplier_keys (
  id uuid primary key default gen_random_uuid(),
  product_code text not null check (product_code in ('44444','44442','44440','22222')),
  key_ciphertext text not null,
  max_uses integer not null default 20 check (max_uses = 20),
  used_uses integer not null default 0 check (used_uses between 0 and max_uses),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists rss_supplier_keys_one_active_per_product
  on rss.supplier_keys(product_code) where is_active;

create table if not exists rss.supplier_key_history (
  id uuid primary key default gen_random_uuid(),
  product_code text not null,
  key_fingerprint text not null,
  max_uses integer not null default 20,
  used_uses integer not null default 0,
  retired_at timestamptz not null default now()
);

create table if not exists rss.supplier_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references rss.orders(id) on delete set null,
  event_type text not null,
  response jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists rss.supplier_key_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references rss.orders(id) on delete cascade,
  supplier_key_id uuid not null references rss.supplier_keys(id),
  product_code text not null,
  state text not null default 'reserved' check (state in ('reserved','submitted','manual_review')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table rss.supplier_jobs add column if not exists attempt_count integer not null default 0;
alter table rss.supplier_jobs add column if not exists available_at timestamptz not null default now();
alter table rss.supplier_jobs add column if not exists started_at timestamptz;
alter table rss.supplier_jobs add column if not exists locked_at timestamptz;
alter table rss.supplier_jobs add column if not exists updated_at timestamptz not null default now();
alter table rss.supplier_jobs add column if not exists error_message text;
alter table rss.supplier_jobs add column if not exists finished_at timestamptz;
create unique index if not exists rss_supplier_jobs_order_uidx on rss.supplier_jobs(order_id);
create index if not exists rss_supplier_jobs_claim_idx on rss.supplier_jobs(state, available_at, created_at);

alter table rss.supplier_keys enable row level security;
alter table rss.supplier_key_history enable row level security;
alter table rss.supplier_key_reservations enable row level security;


create or replace function rss.rotate_supplier_key(
  p_product_code text,p_key_ciphertext text,p_old_fingerprint text default null,p_expected_old_key_id uuid default null
) returns jsonb language plpgsql security definer set search_path = rss, public, pg_temp as $$
declare old_key rss.supplier_keys%rowtype; new_key rss.supplier_keys%rowtype;
begin
  if p_product_code not in ('44444','44442','44440','22222') then return jsonb_build_object('success',false,'reason','INVALID_PRODUCT'); end if;
  select * into old_key from rss.supplier_keys where product_code=p_product_code and is_active for update;
  if old_key.id is not null and p_expected_old_key_id is distinct from old_key.id then
    return jsonb_build_object('success',false,'reason','KEY_CHANGED_CONCURRENTLY');
  end if;
  if old_key.id is not null then
    insert into rss.supplier_key_history(product_code,key_fingerprint,max_uses,used_uses)
    values(p_product_code,coalesce(p_old_fingerprint,'UNAVAILABLE'),old_key.max_uses,old_key.used_uses);
    update rss.supplier_keys set is_active=false,updated_at=now() where id=old_key.id;
  end if;
  insert into rss.supplier_keys(product_code,key_ciphertext,max_uses,used_uses,is_active)
  values(p_product_code,p_key_ciphertext,20,0,true) returning * into new_key;
  return jsonb_build_object('success',true,'id',new_key.id);
end; $$;
revoke all on function rss.rotate_supplier_key(text,text,text,uuid) from public,anon,authenticated;
grant execute on function rss.rotate_supplier_key(text,text,text,uuid) to service_role;

-- Queue paid orders atomically when payment is confirmed.
create or replace function rss.confirm_transaction_paid(
  p_transaction_id uuid,
  p_paid_at timestamptz default now(),
  p_source text default 'webhook',
  p_admin_email text default null
) returns jsonb language plpgsql security definer
set search_path = rss, public, pg_temp as $$
declare tx rss.transactions%rowtype; changed_count integer := 0;
begin
  select * into tx from rss.transactions where id=p_transaction_id for update;
  if not found then return jsonb_build_object('success',false,'reason','TRANSACTION_NOT_FOUND'); end if;
  if tx.payment_status='paid' then return jsonb_build_object('success',true,'duplicate',true,'transaction_id',tx.id); end if;
  if tx.payment_status<>'waiting_payment' then return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_STATE','payment_status',tx.payment_status); end if;
  update rss.transactions set payment_status='paid',paid_at=coalesce(p_paid_at,now()) where id=tx.id;
  with eligible as (
    update rss.orders set delivery_status='queued',supplier_status='QUEUED',supplier_error=null
    where transaction_id=tx.id and delivery_status='waiting_payment' returning id
  ), queued as (
    insert into rss.supplier_jobs(order_id,state,available_at,updated_at)
    select id,'QUEUED',now(),now() from eligible
    on conflict(order_id) do nothing returning id
  ) select count(*) into changed_count from queued;
  insert into public.admin_audit_logs(admin_email,action,target_type,target_id,details)
  values(p_admin_email,'payment_marked_paid','rss_transaction',tx.id::text,
    jsonb_build_object('source',p_source,'supplier','jualanrss_redeem_worker','jobs_queued',changed_count));
  return jsonb_build_object('success',true,'duplicate',false,'transaction_id',tx.id,'orders_queued',changed_count);
end; $$;

create or replace function rss.claim_supplier_job()
returns table(job_id uuid, order_id uuid)
language plpgsql security definer set search_path = rss, public, pg_temp as $$
begin
  return query
  with candidate as (
    select j.id from rss.supplier_jobs j
    where j.state='QUEUED' and coalesce(j.available_at,now())<=now()
    order by j.created_at for update skip locked limit 1
  ), claimed as (
    update rss.supplier_jobs j set state='PROCESSING',locked_at=now(),started_at=now(),
      updated_at=now(),attempt_count=coalesce(j.attempt_count,0)+1
    from candidate c where j.id=c.id returning j.id,j.order_id
  ) select claimed.id,claimed.order_id from claimed;
end; $$;

-- Reserve exactly one active product key per order, incrementing the 20-use quota atomically.
create or replace function rss.reserve_supplier_key(p_order_id uuid)
returns jsonb language plpgsql security definer set search_path = rss, public, pg_temp as $$
declare o rss.orders%rowtype; k rss.supplier_keys%rowtype;
begin
  select * into o from rss.orders where id=p_order_id for update;
  if not found then return jsonb_build_object('success',false,'reason','ORDER_NOT_FOUND'); end if;
  if exists(select 1 from rss.supplier_key_reservations where order_id=p_order_id) then
    return jsonb_build_object('success',false,'reason','KEY_ALREADY_RESERVED');
  end if;
  select * into k from rss.supplier_keys
   where product_code=o.product_code and is_active and used_uses<max_uses
   order by created_at desc limit 1 for update;
  if not found then return jsonb_build_object('success',false,'reason','SUPPLIER_KEY_UNAVAILABLE'); end if;
  update rss.supplier_keys set used_uses=used_uses+1,updated_at=now() where id=k.id returning * into k;
  insert into rss.supplier_key_reservations(order_id,supplier_key_id,product_code,state)
  values(p_order_id,k.id,o.product_code,'reserved');
  update rss.orders set supplier_status='SUBMITTING',supplier_attempted_at=now() where id=o.id;
  return jsonb_build_object('success',true,'key_id',k.id,'key_ciphertext',k.key_ciphertext,'product_code',k.product_code,'used_uses',k.used_uses,'max_uses',k.max_uses);
end; $$;

create or replace function rss.release_supplier_reservation(p_order_id uuid,p_reason text default null)
returns jsonb language plpgsql security definer set search_path = rss, public, pg_temp as $$
declare r rss.supplier_key_reservations%rowtype;
begin
  select * into r from rss.supplier_key_reservations where order_id=p_order_id and state='reserved' for update;
  if not found then return jsonb_build_object('success',false,'reason','RESERVATION_NOT_FOUND'); end if;
  update rss.supplier_keys set used_uses=greatest(0,used_uses-1),updated_at=now() where id=r.supplier_key_id;
  delete from rss.supplier_key_reservations where id=r.id;
  update rss.supplier_jobs set state='QUEUED',available_at=now()+interval '30 seconds',locked_at=null,started_at=null,
    error_message=p_reason,updated_at=now() where order_id=p_order_id;
  update rss.orders set delivery_status='queued',supplier_status='QUEUED',supplier_attempted_at=null,supplier_error=p_reason where id=p_order_id;
  return jsonb_build_object('success',true);
end; $$;

create or replace function rss.finish_supplier_job(
  p_order_id uuid,p_status text,p_supplier_order_id text default null,p_error text default null
) returns jsonb language plpgsql security definer set search_path = rss, public, pg_temp as $$
declare final_state text;
begin
  if p_status not in ('submitted','manual_review') then return jsonb_build_object('success',false,'reason','INVALID_STATUS'); end if;
  final_state := case when p_status='submitted' then 'COMPLETED' else 'MANUAL_REVIEW' end;
  update rss.supplier_jobs set state=final_state,error_message=p_error,finished_at=now(),locked_at=null,updated_at=now()
   where order_id=p_order_id;
  update rss.orders set delivery_status=case when p_status='submitted' then 'submitted' else 'manual_review' end,
    supplier_status=upper(p_status),supplier_order_id=coalesce(p_supplier_order_id,supplier_order_id),supplier_error=p_error
   where id=p_order_id;
  update rss.supplier_key_reservations set state=case when p_status='submitted' then 'submitted' else 'manual_review' end,updated_at=now()
   where order_id=p_order_id;
  insert into rss.supplier_logs(order_id,event_type,response)
  values(p_order_id,case when p_status='submitted' then 'redeem_submitted' else 'redeem_manual_review' end,
    jsonb_build_object('supplier_order_id',p_supplier_order_id,'error',p_error));
  return jsonb_build_object('success',true,'status',p_status);
end; $$;

revoke all on function rss.claim_supplier_job() from public,anon,authenticated;
revoke all on function rss.reserve_supplier_key(uuid) from public,anon,authenticated;
revoke all on function rss.finish_supplier_job(uuid,text,text,text) from public,anon,authenticated;
revoke all on function rss.release_supplier_reservation(uuid,text) from public,anon,authenticated;
revoke all on function rss.confirm_transaction_paid(uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function rss.claim_supplier_job() to service_role;
grant execute on function rss.reserve_supplier_key(uuid) to service_role;
grant execute on function rss.finish_supplier_job(uuid,text,text,text) to service_role;
grant execute on function rss.release_supplier_reservation(uuid,text) to service_role;
grant execute on function rss.confirm_transaction_paid(uuid,timestamptz,text,text) to service_role;

commit;
notify pgrst,'reload schema';
