-- AJRASTORE unified fixes: dynamic supplier product keys + default JraPay cashback.
-- Additive and safe for existing order/member/financial records.
begin;

-- Supplier keys follow the active RSS master product catalogue instead of a hard-coded list.

-- Align database-level Kingdom validation with the current storefront policy.
alter table rss.orders drop constraint if exists rss_orders_kingdom_1_1940_check;
alter table rss.orders drop constraint if exists rss_orders_kingdom_valid_check;
alter table rss.orders add constraint rss_orders_kingdom_valid_check
  check (kingdom between 1 and 2011 and kingdom <> 2000);

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid='rss.supplier_keys'::regclass and contype='c'
      and pg_get_constraintdef(oid) ilike '%product_code%'
  loop
    execute format('alter table rss.supplier_keys drop constraint %I', c.conname);
  end loop;
end;
$$;

create or replace function rss.rotate_supplier_key(
  p_product_code text,
  p_key_ciphertext text,
  p_old_fingerprint text default null,
  p_expected_old_key_id uuid default null
) returns jsonb
language plpgsql security definer
set search_path = rss, public, pg_temp
as $$
declare
  old_key rss.supplier_keys%rowtype;
  new_key rss.supplier_keys%rowtype;
begin
  if not exists (select 1 from rss.products p where p.code = p_product_code and coalesce(p.is_active,true)) then
    return jsonb_build_object('success',false,'reason','INVALID_OR_INACTIVE_PRODUCT');
  end if;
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
end;
$$;
revoke all on function rss.rotate_supplier_key(text,text,text,uuid) from public,anon,authenticated;
grant execute on function rss.rotate_supplier_key(text,text,text,uuid) to service_role;

insert into rss.site_settings(setting_key,setting_value,updated_at)
values ('deposit_cashback_percent','10'::jsonb,now())
on conflict (setting_key) do update set setting_value='10'::jsonb, updated_at=now();



-- Worker monitor reads RSS schema, so keep a dedicated RSS heartbeat table.
create table if not exists rss.worker_heartbeats (
  worker_id text primary key,
  status text not null default 'online',
  current_order_id uuid references rss.orders(id) on delete set null,
  last_seen_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);
create index if not exists rss_worker_heartbeats_last_seen_idx on rss.worker_heartbeats(last_seen_at desc);
revoke all on rss.worker_heartbeats from public,anon,authenticated;
grant all privileges on rss.worker_heartbeats to service_role;

-- Restore the audit table used by JraPay/RSS payment RPCs.
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  admin_email text,
  action text not null,
  target_type text,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists admin_audit_logs_created_at_idx on public.admin_audit_logs(created_at desc);
alter table public.admin_audit_logs enable row level security;
grant all privileges on table public.admin_audit_logs to service_role;

-- Keep existing promo data; add the field expected by the current admin UI/API.
alter table rss.promo_codes add column if not exists max_discount bigint;
alter table public.promo_codes add column if not exists max_discount bigint;

-- Ensure the giveaway ticket store exists in production without replacing existing rows.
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
grant all privileges on table public.giveaway_tickets to service_role;

-- Stats RPC used by the giveaway ticket list endpoint.
create or replace function public.get_giveaway_stats()
returns table(total_tickets bigint,total_participants bigint)
language sql stable security definer set search_path=public,pg_temp as $$
  select count(*)::bigint, count(distinct whatsapp)::bigint from public.giveaway_tickets;
$$;
revoke all on function public.get_giveaway_stats() from public,anon;
grant execute on function public.get_giveaway_stats() to service_role, authenticated;

-- Apply the 10% JraPay cashback policy when a deposit is confirmed.
create or replace function rss.confirm_wallet_deposit(
  p_deposit_id uuid,
  p_paid_at timestamptz default now()
) returns jsonb
language plpgsql security definer
set search_path = rss, public, pg_temp
as $$
declare
  d rss.wallet_deposits%rowtype;
  bonus bigint;
  cashback_percent numeric := 10;
begin
  select * into d from rss.wallet_deposits where id=p_deposit_id for update;
  if not found then return jsonb_build_object('success',false,'reason','DEPOSIT_NOT_FOUND'); end if;
  if d.status='paid' then return jsonb_build_object('success',true,'duplicate',true,'deposit',d.amount,'cashback',d.cashback); end if;
  if d.status not in ('waiting_payment','pending') then return jsonb_build_object('success',false,'reason','INVALID_STATE'); end if;
  select coalesce((setting_value #>> '{}')::numeric,10) into cashback_percent
    from rss.site_settings where setting_key='deposit_cashback_percent';
  cashback_percent := greatest(0,least(30,coalesce(cashback_percent,10)));
  bonus := floor(d.amount * cashback_percent / 100);
  update rss.wallet_deposits set status='paid',cashback=bonus,paid_at=coalesce(p_paid_at,now()) where id=d.id;
  update rss.member_wallets set balance=balance+d.amount+bonus,updated_at=now() where user_id=d.user_id;
  if not found then insert into rss.member_wallets(user_id,balance) values(d.user_id,d.amount+bonus); end if;
  insert into rss.wallet_transactions(user_id,deposit_id,type,amount,description)
  values (d.user_id,d.id,'deposit',d.amount,'Deposit JraPay'),
         (d.user_id,d.id,'cashback',bonus,'Cashback deposit '||cashback_percent||'%');
  return jsonb_build_object('success',true,'duplicate',false,'deposit',d.amount,'cashback',bonus,'cashback_percent',cashback_percent);
end;
$$;
revoke all on function rss.confirm_wallet_deposit(uuid,timestamptz) from public,anon,authenticated;
grant execute on function rss.confirm_wallet_deposit(uuid,timestamptz) to service_role;

commit;

notify pgrst, 'reload schema';
