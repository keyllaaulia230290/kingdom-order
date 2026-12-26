-- RSS FAST (WinkyShop) and RSS SLOW (OldCat), isolated from the legacy JualanRSS integration.
-- Additive migration: existing products, vouchers, orders, and transaction history remain intact.
begin;

alter table rss.orders add column if not exists service_code text;
alter table rss.orders add column if not exists service_product_name text;
alter table rss.orders add column if not exists unit_price bigint;
alter table rss.orders add column if not exists target_text text;
alter table rss.orders add column if not exists supplier_confirmation jsonb;
alter table rss.transactions add column if not exists service_code text;
alter table rss.transactions add column if not exists supplier text;

alter table rss.orders drop constraint if exists rss_orders_kingdom_valid_check;
alter table rss.orders drop constraint if exists rss_orders_kingdom_1_1940_check;
alter table rss.orders add constraint rss_orders_kingdom_1_1900_check check (kingdom between 1 and 1900) not valid;
alter table rss.orders add column if not exists supplier_attempt_count integer not null default 0;
alter table rss.orders add column if not exists supplier_next_attempt_at timestamptz;
alter table rss.orders drop constraint if exists rss_orders_supplier_check;
alter table rss.orders add constraint rss_orders_supplier_check check (supplier in ('jualanrss','oldcat','winkyshop'));
alter table rss.orders drop constraint if exists rss_orders_service_supplier_check;
alter table rss.orders add constraint rss_orders_service_supplier_check check (
  service_code is null or (service_code='fast' and supplier='winkyshop') or (service_code='slow' and supplier='oldcat')
);
alter table rss.transactions drop constraint if exists rss_transactions_service_code_check;
alter table rss.transactions add constraint rss_transactions_service_code_check check (service_code is null or service_code in ('fast','slow'));
alter table rss.transactions drop constraint if exists rss_transactions_supplier_check;
alter table rss.transactions add constraint rss_transactions_supplier_check check (supplier is null or supplier in ('jualanrss','oldcat','winkyshop'));

create table if not exists rss.service_products (
  id uuid primary key default gen_random_uuid(),
  service_code text not null check (service_code in ('fast','slow')),
  code text not null check (length(trim(code)) between 1 and 80),
  name text not null check (length(trim(name)) between 1 and 120),
  description text not null default '',
  price bigint not null check (price > 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(service_code,code)
);
create index if not exists rss_service_products_public_idx on rss.service_products(service_code,is_active,sort_order,created_at);
alter table rss.service_products enable row level security;
grant all privileges on rss.service_products to service_role;

-- Copy the existing catalogue into independent service catalogues. FAST is initialized 20% above
-- the current price and SLOW retains the current price; admins can change every row independently.
insert into rss.service_products(service_code,code,name,description,price,is_active,sort_order)
select 'slow',p.code,p.name,coalesce(p.description,''),greatest(1,coalesce(p.price,0)),coalesce(p.is_active,true),row_number() over(order by p.code)::integer
from rss.products p where coalesce(p.price,0)>0
on conflict(service_code,code) do nothing;
insert into rss.service_products(service_code,code,name,description,price,is_active,sort_order)
select 'fast',p.code,p.name,coalesce(p.description,''),greatest(1,round(coalesce(p.price,0)*1.20)),coalesce(p.is_active,true),row_number() over(order by p.code)::integer
from rss.products p where coalesce(p.price,0)>0
on conflict(service_code,code) do nothing;

alter table rss.supplier_settings add column if not exists maintenance_mode boolean not null default false;
alter table rss.supplier_settings drop constraint if exists supplier_settings_supplier_check;
alter table rss.supplier_settings drop constraint if exists rss_supplier_settings_supplier_check;
alter table rss.supplier_settings add constraint rss_supplier_settings_supplier_check check (supplier in ('jualanrss','oldcat','winkyshop'));
insert into rss.supplier_settings(supplier,is_active,maintenance_mode) values
  ('jualanrss',false,true),('oldcat',true,false),('winkyshop',true,false)
on conflict(supplier) do nothing;
-- JualanRSS is explicitly disabled for new use, while its code and historical records stay available.
update rss.supplier_settings set is_active=false,maintenance_mode=true,updated_at=now() where supplier='jualanrss';

create table if not exists rss.winkyshop_vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(trim(code)) > 0),
  product_code text not null,
  status text not null default 'unused' check (status in ('unused','reserved','used','manual_review')),
  reserved_order_id uuid unique references rss.orders(id) on delete set null,
  reserved_at timestamptz,
  used_order_id uuid unique references rss.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  deleted_at timestamptz
);
create index if not exists rss_winkyshop_vouchers_stock_idx on rss.winkyshop_vouchers(product_code,created_at)
  where status='unused' and reserved_order_id is null and deleted_at is null;
create index if not exists rss_winkyshop_vouchers_history_idx on rss.winkyshop_vouchers(created_at desc);
alter table rss.winkyshop_vouchers enable row level security;
grant all privileges on rss.winkyshop_vouchers to service_role;

alter table rss.oldcat_vouchers add column if not exists deleted_at timestamptz;
alter table rss.oldcat_vouchers drop constraint if exists oldcat_vouchers_status_check;
alter table rss.oldcat_vouchers add constraint oldcat_vouchers_status_check check (status in ('unused','reserved','used','manual_review'));
update rss.oldcat_vouchers set status='reserved' where reserved_order_id is not null and status='unused';
create index if not exists rss_oldcat_vouchers_available_idx on rss.oldcat_vouchers(product_code,created_at)
  where status='unused' and reserved_order_id is null and deleted_at is null;

create table if not exists rss.winkyshop_worker_status (
  id integer primary key default 1 check(id=1),
  instance_id uuid,
  is_running boolean not null default false,
  chromium_status text not null default 'stopped' check(chromium_status in ('stopped','launching','running','closed')),
  current_order_id uuid references rss.orders(id) on delete set null,
  last_seen_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into rss.winkyshop_worker_status(id) values(1) on conflict(id) do nothing;
create table if not exists rss.winkyshop_worker_logs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  level text not null check(level in ('INFO','SUCCESS','ERROR')),
  message text not null,
  order_id uuid references rss.orders(id) on delete set null,
  confirmation jsonb
);
create index if not exists rss_winkyshop_worker_logs_created_idx on rss.winkyshop_worker_logs(created_at desc);
create index if not exists rss_winkyshop_worker_logs_order_idx on rss.winkyshop_worker_logs(order_id,created_at desc);
alter table rss.winkyshop_worker_status enable row level security;
alter table rss.winkyshop_worker_logs enable row level security;
grant all privileges on rss.winkyshop_worker_status,rss.winkyshop_worker_logs to service_role;

insert into rss.site_settings(setting_key,setting_value,updated_at)
values('rss_order_terms',jsonb_build_object(
  'title','BACA! BACA! BACA! BACA!',
  'items',jsonb_build_array(
    'Pastikan seluruh informasi akun dan lokasi pengiriman sudah benar.',
    'Periksa nama castle, guild, Kingdom, X, dan Y sebelum melakukan pembayaran.',
    'Kesalahan informasi pengiriman yang diberikan pembeli merupakan tanggung jawab pembeli.',
    'Tidak ada refund untuk kesalahan informasi pengiriman yang disebabkan oleh pembeli.'
  )
),now()) on conflict(setting_key) do nothing;

-- Payment callbacks enqueue only the selected FAST/SLOW worker. Legacy JualanRSS orders are
-- retained for history but never trigger a new external supplier request.
create or replace function rss.confirm_transaction_paid(
  p_transaction_id uuid,p_paid_at timestamptz default now(),p_source text default 'webhook',p_admin_email text default null
) returns jsonb language plpgsql security definer set search_path=rss,public,pg_temp as $$
declare tx rss.transactions%rowtype; changed_count integer:=0; disabled_count integer:=0; legacy_enabled boolean:=false;
begin
  select * into tx from rss.transactions where id=p_transaction_id for update;
  if not found then return jsonb_build_object('success',false,'reason','TRANSACTION_NOT_FOUND'); end if;
  if tx.payment_status='paid' then return jsonb_build_object('success',true,'duplicate',true,'transaction_id',tx.id); end if;
  if tx.payment_status<>'waiting_payment' then return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_STATE','payment_status',tx.payment_status); end if;
  update rss.transactions set payment_status='paid',paid_at=coalesce(p_paid_at,now()) where id=tx.id;
  update rss.orders set delivery_status='queued',supplier_status='QUEUED',supplier_error=null
    where transaction_id=tx.id and supplier in ('oldcat','winkyshop') and delivery_status='waiting_payment';
  select coalesce(is_active,false) into legacy_enabled from rss.supplier_settings where supplier='jualanrss';
  if legacy_enabled then
    with eligible as (
      update rss.orders set delivery_status='queued',supplier_status='QUEUED',supplier_error=null
      where transaction_id=tx.id and supplier='jualanrss' and delivery_status='waiting_payment' returning id
    ) insert into rss.supplier_jobs(order_id,state,available_at,updated_at)
      select id,'QUEUED',now(),now() from eligible on conflict(order_id) do nothing;
  else
    update rss.orders set delivery_status='manual_review',supplier_status='SUPPLIER_DISABLED',
      supplier_error='JualanRSS dinonaktifkan untuk pesanan baru; perlu pemeriksaan admin.'
      where transaction_id=tx.id and supplier='jualanrss' and delivery_status='waiting_payment';
    get diagnostics disabled_count=row_count;
  end if;
  insert into public.admin_audit_logs(admin_email,action,target_type,target_id,details)
  values(p_admin_email,'payment_marked_paid','rss_transaction',tx.id::text,
    jsonb_build_object('source',p_source,'fast_slow_orders_queued',true,'jualanrss_orders_manual_review',disabled_count));
  select count(*) into changed_count from rss.orders where transaction_id=tx.id and delivery_status='queued' and supplier in ('oldcat','winkyshop');
  return jsonb_build_object('success',true,'duplicate',false,'transaction_id',tx.id,'orders_queued',changed_count);
end; $$;

create or replace function rss.start_winkyshop_worker(p_instance_id uuid) returns boolean
language plpgsql security definer set search_path=rss,public,pg_temp as $$
declare changed integer;
begin
  insert into rss.winkyshop_worker_status(id,instance_id,is_running,chromium_status,last_seen_at,updated_at)
  values(1,p_instance_id,true,'stopped',now(),now())
  on conflict(id) do update set instance_id=excluded.instance_id,is_running=true,chromium_status='stopped',
    current_order_id=null,last_seen_at=now(),updated_at=now()
  where not rss.winkyshop_worker_status.is_running or rss.winkyshop_worker_status.last_seen_at<now()-interval '45 seconds';
  get diagnostics changed=row_count;
  return changed=1;
end; $$;

create or replace function rss.claim_winkyshop_order(p_instance_id uuid) returns jsonb
language plpgsql security definer set search_path=rss,public,pg_temp as $$
declare worker rss.winkyshop_worker_status%rowtype; o rss.orders%rowtype; v rss.winkyshop_vouchers%rowtype;
begin
  select * into worker from rss.winkyshop_worker_status where id=1 and instance_id=p_instance_id and is_running and current_order_id is null for update;
  if not found then return jsonb_build_object('success',false,'reason','WORKER_BUSY_OR_STOPPED'); end if;
  if not exists(select 1 from rss.supplier_settings where supplier='winkyshop' and is_active and not maintenance_mode) then
    return jsonb_build_object('success',false,'reason','SUPPLIER_OFFLINE');
  end if;
  select ord.* into o from rss.orders ord join rss.transactions t on t.id=ord.transaction_id
    where ord.service_code='fast' and ord.supplier='winkyshop' and ord.delivery_status='queued' and ord.supplier_attempt_count<3
      and (ord.supplier_next_attempt_at is null or ord.supplier_next_attempt_at<=now()) and t.payment_status='paid'
      and exists(select 1 from rss.winkyshop_vouchers available where available.product_code=ord.product_code
        and available.status='unused' and available.reserved_order_id is null and available.deleted_at is null)
    order by ord.created_at for update of ord skip locked limit 1;
  if not found then return jsonb_build_object('success',false,'reason','NO_ORDER'); end if;
  select * into v from rss.winkyshop_vouchers where product_code=o.product_code and status='unused'
    and reserved_order_id is null and deleted_at is null order by created_at,id for update skip locked limit 1;
  if not found then return jsonb_build_object('success',false,'reason','NO_MATCHING_VOUCHER'); end if;
  update rss.winkyshop_vouchers set status='reserved',reserved_order_id=o.id,reserved_at=now() where id=v.id;
  update rss.orders set delivery_status='processing',supplier_status='PROCESSING',supplier_error=null,supplier_attempt_count=supplier_attempt_count+1,supplier_next_attempt_at=null where id=o.id;
  update rss.winkyshop_worker_status set current_order_id=o.id,last_seen_at=now(),updated_at=now() where id=1 and instance_id=p_instance_id;
  return jsonb_build_object('success',true,'order',jsonb_build_object('id',o.id,'product_code',o.product_code,
    'player_name',o.player_name,'guild',o.guild,'kingdom',o.kingdom,'x',o.x,'y',o.y,'target_text',o.target_text,
    'voucher_id',v.id,'voucher_code',v.code));
end; $$;

create or replace function rss.begin_winkyshop_redeem(p_order_id uuid,p_instance_id uuid) returns boolean
language plpgsql security definer set search_path=rss,public,pg_temp as $$
declare changed integer;
begin
  update rss.orders set supplier_status='SUBMITTING',supplier_attempted_at=now()
  where id=p_order_id and supplier='winkyshop' and service_code='fast' and delivery_status='processing'
    and supplier_status='PROCESSING' and supplier_order_id is null
    and exists(select 1 from rss.winkyshop_worker_status where id=1 and instance_id=p_instance_id and current_order_id=p_order_id);
  get diagnostics changed=row_count; return changed=1;
end; $$;

create or replace function rss.complete_winkyshop_order(p_order_id uuid,p_voucher_id uuid,p_instance_id uuid,p_confirmation jsonb) returns jsonb
language plpgsql security definer set search_path=rss,public,pg_temp as $$
declare o rss.orders%rowtype;
begin
  select * into o from rss.orders where id=p_order_id for update;
  if not found then return jsonb_build_object('success',false,'reason','ORDER_NOT_FOUND'); end if;
  if not exists(select 1 from rss.winkyshop_worker_status where id=1 and instance_id=p_instance_id and current_order_id=p_order_id)
    then return jsonb_build_object('success',false,'reason','WORKER_OWNERSHIP_CHANGED'); end if;
  if not exists(select 1 from rss.winkyshop_vouchers where id=p_voucher_id and reserved_order_id=p_order_id and status='reserved' for update)
    then return jsonb_build_object('success',false,'reason','VOUCHER_RESERVATION_MISSING'); end if;
  if o.supplier_order_id is not null then return jsonb_build_object('success',true,'duplicate',true); end if;
  if o.supplier<>'winkyshop' or o.service_code<>'fast' or o.delivery_status<>'processing' or o.supplier_status<>'SUBMITTING'
    then return jsonb_build_object('success',false,'reason','ORDER_STATE_CHANGED'); end if;
  update rss.orders set delivery_status='submitted',supplier_status='ORDER_DISPATCHED',supplier_confirmation=coalesce(p_confirmation,'{}'::jsonb),supplier_error=null,supplier_next_attempt_at=null where id=p_order_id;
  update rss.winkyshop_vouchers set status='used',used_order_id=p_order_id,used_at=now(),reserved_order_id=null,reserved_at=null where id=p_voucher_id;
  update rss.winkyshop_worker_status set current_order_id=null,last_seen_at=now(),updated_at=now() where id=1 and instance_id=p_instance_id;
  return jsonb_build_object('success',true,'status','submitted');
end; $$;

create or replace function rss.fail_winkyshop_order(p_order_id uuid,p_voucher_id uuid,p_instance_id uuid,p_error text,p_release_voucher boolean) returns jsonb
language plpgsql security definer set search_path=rss,public,pg_temp as $$
declare o rss.orders%rowtype;
begin
  select * into o from rss.orders where id=p_order_id for update;
  if not found then return jsonb_build_object('success',false,'reason','ORDER_NOT_FOUND'); end if;
  if not exists(select 1 from rss.winkyshop_worker_status where id=1 and instance_id=p_instance_id and current_order_id=p_order_id)
    then return jsonb_build_object('success',false,'reason','WORKER_OWNERSHIP_CHANGED'); end if;
  if o.supplier_order_id is not null then return jsonb_build_object('success',false,'reason','ORDER_ALREADY_SUBMITTED'); end if;
  if p_release_voucher then
    update rss.orders set delivery_status=case when supplier_attempt_count<3 then 'queued' else 'manual_review' end,
      supplier_status=case when supplier_attempt_count<3 then 'QUEUED' else 'MANUAL_REVIEW' end,
      supplier_error=left(coalesce(p_error,'WinkyShop worker gagal.'),1000),supplier_attempted_at=null,
      supplier_next_attempt_at=case when supplier_attempt_count<3 then now()+interval '30 seconds' else null end where id=p_order_id;
    update rss.winkyshop_vouchers set status='unused',reserved_order_id=null,reserved_at=null where id=p_voucher_id and reserved_order_id=p_order_id and status='reserved';
  else
    update rss.orders set delivery_status='manual_review',supplier_status='MANUAL_REVIEW',supplier_error=left(coalesce(p_error,'Hasil submit WinkyShop belum dapat dipastikan.'),1000) where id=p_order_id;
    update rss.winkyshop_vouchers set status='manual_review' where id=p_voucher_id and reserved_order_id=p_order_id and status='reserved';
  end if;
  update rss.winkyshop_worker_status set current_order_id=null,last_seen_at=now(),updated_at=now() where id=1 and instance_id=p_instance_id;
  return jsonb_build_object('success',true);
end; $$;

-- OldCat worker reservation now uses explicit voucher statuses and releases pre-submit errors for a bounded retry.
create or replace function rss.claim_oldcat_order(p_instance_id uuid) returns jsonb
language plpgsql security definer set search_path=rss,public,pg_temp as $$
declare worker rss.oldcat_worker_status%rowtype; o rss.orders%rowtype; v rss.oldcat_vouchers%rowtype; waiting_message text;
begin
  select * into worker from rss.oldcat_worker_status where id=1 and instance_id=p_instance_id and is_running and current_order_id is null for update;
  if not found then return jsonb_build_object('success',false,'reason','WORKER_BUSY_OR_STOPPED'); end if;
  if not exists(select 1 from rss.supplier_settings where supplier='oldcat' and is_active and not maintenance_mode)
    then return jsonb_build_object('success',false,'reason','SUPPLIER_OFFLINE'); end if;
  select ord.* into o from rss.orders ord join rss.transactions t on t.id=ord.transaction_id
    where ord.service_code='slow' and ord.supplier='oldcat' and ord.delivery_status='queued' and ord.supplier_attempt_count<3
      and (ord.supplier_next_attempt_at is null or ord.supplier_next_attempt_at<=now()) and t.payment_status='paid'
      and exists(select 1 from rss.oldcat_vouchers a where a.product_code=ord.product_code and a.status='unused' and a.reserved_order_id is null and a.deleted_at is null)
    order by ord.created_at for update of ord skip locked limit 1;
  if not found then
    select ord.* into o from rss.orders ord join rss.transactions t on t.id=ord.transaction_id
      where ord.service_code='slow' and ord.supplier='oldcat' and ord.delivery_status='queued' and ord.supplier_attempt_count<3
        and (ord.supplier_next_attempt_at is null or ord.supplier_next_attempt_at<=now()) and t.payment_status='paid'
        and not exists(select 1 from rss.oldcat_vouchers a where a.product_code=ord.product_code and a.status='unused' and a.reserved_order_id is null and a.deleted_at is null)
      order by ord.created_at for update of ord skip locked limit 1;
    if found then
      waiting_message:='Menunggu voucher OldCat paket '||o.product_code||'.';
      update rss.orders set supplier_error=waiting_message where id=o.id and supplier_error is distinct from waiting_message;
      insert into rss.oldcat_worker_logs(level,message,order_id) select 'INFO',waiting_message,o.id where not exists(
        select 1 from rss.oldcat_worker_logs where order_id=o.id and message=waiting_message and created_at>now()-interval '10 minutes');
      return jsonb_build_object('success',false,'reason','NO_MATCHING_VOUCHER','order_id',o.id);
    end if;
    return jsonb_build_object('success',false,'reason','NO_ORDER');
  end if;
  select * into v from rss.oldcat_vouchers where product_code=o.product_code and status='unused' and reserved_order_id is null and deleted_at is null
    order by created_at,id for update skip locked limit 1;
  if not found then return jsonb_build_object('success',false,'reason','NO_MATCHING_VOUCHER','order_id',o.id); end if;
  update rss.oldcat_vouchers set status='reserved',reserved_order_id=o.id,reserved_at=now() where id=v.id;
  update rss.orders set delivery_status='processing',supplier_status='PROCESSING',supplier_error=null,supplier_attempt_count=supplier_attempt_count+1,supplier_next_attempt_at=null where id=o.id;
  update rss.oldcat_worker_status set current_order_id=o.id,last_seen_at=now(),updated_at=now() where id=1 and instance_id=p_instance_id;
  return jsonb_build_object('success',true,'order',jsonb_build_object('id',o.id,'product_code',o.product_code,'player_name',o.player_name,'guild',o.guild,
    'kingdom',o.kingdom,'x',o.x,'y',o.y,'transaction_id',o.transaction_id,'target_text',o.target_text,'voucher_id',v.id,'voucher_code',v.code));
end; $$;

create or replace function rss.complete_oldcat_order(p_order_id uuid,p_voucher_id uuid,p_instance_id uuid,p_order_code text) returns jsonb
language plpgsql security definer set search_path=rss,public,pg_temp as $$
declare o rss.orders%rowtype;
begin
  if length(trim(coalesce(p_order_code,'')))<3 then return jsonb_build_object('success',false,'reason','ORDER_CODE_REQUIRED'); end if;
  select * into o from rss.orders where id=p_order_id for update;
  if not found then return jsonb_build_object('success',false,'reason','ORDER_NOT_FOUND'); end if;
  if not exists(select 1 from rss.oldcat_worker_status where id=1 and instance_id=p_instance_id and current_order_id=p_order_id)
    then return jsonb_build_object('success',false,'reason','WORKER_OWNERSHIP_CHANGED'); end if;
  if not exists(select 1 from rss.oldcat_vouchers where id=p_voucher_id and reserved_order_id=p_order_id and status='reserved' for update)
    then return jsonb_build_object('success',false,'reason','VOUCHER_RESERVATION_MISSING'); end if;
  if o.supplier_order_id is not null then return jsonb_build_object('success',o.supplier_order_id=p_order_code,'duplicate',true); end if;
  if o.supplier<>'oldcat' or o.service_code<>'slow' or o.delivery_status<>'processing' or o.supplier_status<>'SUBMITTING'
    then return jsonb_build_object('success',false,'reason','ORDER_STATE_CHANGED'); end if;
  update rss.orders set supplier_order_id=trim(p_order_code),delivery_status='submitted',supplier_status='SUBMITTED',supplier_error=null,supplier_next_attempt_at=null where id=p_order_id;
  update rss.oldcat_vouchers set status='used',used_order_id=p_order_id,used_at=now(),reserved_order_id=null,reserved_at=null where id=p_voucher_id;
  update rss.oldcat_worker_status set current_order_id=null,last_seen_at=now(),updated_at=now() where id=1 and instance_id=p_instance_id;
  return jsonb_build_object('success',true,'order_code',trim(p_order_code));
end; $$;

create or replace function rss.fail_oldcat_order(p_order_id uuid,p_voucher_id uuid,p_instance_id uuid,p_error text,p_release_voucher boolean) returns jsonb
language plpgsql security definer set search_path=rss,public,pg_temp as $$
declare o rss.orders%rowtype;
begin
  select * into o from rss.orders where id=p_order_id for update;
  if not found then return jsonb_build_object('success',false,'reason','ORDER_NOT_FOUND'); end if;
  if not exists(select 1 from rss.oldcat_worker_status where id=1 and instance_id=p_instance_id and current_order_id=p_order_id)
    then return jsonb_build_object('success',false,'reason','WORKER_OWNERSHIP_CHANGED'); end if;
  if o.supplier_order_id is not null then return jsonb_build_object('success',false,'reason','ORDER_ALREADY_SUBMITTED'); end if;
  if p_release_voucher then
    update rss.orders set delivery_status=case when supplier_attempt_count<3 then 'queued' else 'manual_review' end,
      supplier_status=case when supplier_attempt_count<3 then 'QUEUED' else 'MANUAL_REVIEW' end,
      supplier_error=left(coalesce(p_error,'OldCat worker gagal.'),1000),supplier_attempted_at=null,
      supplier_next_attempt_at=case when supplier_attempt_count<3 then now()+interval '30 seconds' else null end where id=p_order_id;
    update rss.oldcat_vouchers set status='unused',reserved_order_id=null,reserved_at=null where id=p_voucher_id and reserved_order_id=p_order_id and status='reserved';
  else
    update rss.orders set delivery_status='manual_review',supplier_status='MANUAL_REVIEW',supplier_error=left(coalesce(p_error,'Hasil submit OldCat belum dapat dipastikan.'),1000) where id=p_order_id;
    update rss.oldcat_vouchers set status='manual_review' where id=p_voucher_id and reserved_order_id=p_order_id and status='reserved';
  end if;
  update rss.oldcat_worker_status set current_order_id=null,last_seen_at=now(),updated_at=now() where id=1 and instance_id=p_instance_id;
  return jsonb_build_object('success',true);
end; $$;

revoke all on function rss.start_winkyshop_worker(uuid) from public,anon,authenticated;
revoke all on function rss.claim_winkyshop_order(uuid) from public,anon,authenticated;
revoke all on function rss.begin_winkyshop_redeem(uuid,uuid) from public,anon,authenticated;
revoke all on function rss.complete_winkyshop_order(uuid,uuid,uuid,jsonb) from public,anon,authenticated;
revoke all on function rss.fail_winkyshop_order(uuid,uuid,uuid,text,boolean) from public,anon,authenticated;
revoke all on function rss.claim_oldcat_order(uuid) from public,anon,authenticated;
revoke all on function rss.complete_oldcat_order(uuid,uuid,uuid,text) from public,anon,authenticated;
revoke all on function rss.fail_oldcat_order(uuid,uuid,uuid,text,boolean) from public,anon,authenticated;
revoke all on function rss.confirm_transaction_paid(uuid,timestamptz,text,text) from public,anon,authenticated;
grant execute on function rss.start_winkyshop_worker(uuid) to service_role;
grant execute on function rss.claim_winkyshop_order(uuid) to service_role;
grant execute on function rss.begin_winkyshop_redeem(uuid,uuid) to service_role;
grant execute on function rss.complete_winkyshop_order(uuid,uuid,uuid,jsonb) to service_role;
grant execute on function rss.fail_winkyshop_order(uuid,uuid,uuid,text,boolean) to service_role;
grant execute on function rss.claim_oldcat_order(uuid) to service_role;
grant execute on function rss.complete_oldcat_order(uuid,uuid,uuid,text) to service_role;
grant execute on function rss.fail_oldcat_order(uuid,uuid,uuid,text,boolean) to service_role;
grant execute on function rss.confirm_transaction_paid(uuid,timestamptz,text,text) to service_role;

commit;
notify pgrst,'reload schema';
