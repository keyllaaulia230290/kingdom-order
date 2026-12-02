-- AJRASTORE Member + JraPay. Run after the existing AJRASTORE migrations.
create extension if not exists pgcrypto;

alter table public.orders drop constraint if exists orders_kingdom_1_1985_check;
do $$ declare c record; begin
  for c in select conname from pg_constraint where conrelid='public.orders'::regclass and contype='c' and pg_get_constraintdef(oid) ilike '%kingdom%' loop
    execute format('alter table public.orders drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.orders add constraint orders_kingdom_1_1940_check check (kingdom between 1 and 1940) not valid;
alter table public.orders validate constraint orders_kingdom_1_1940_check;

alter table public.transactions add column if not exists member_id uuid references auth.users(id) on delete set null;
alter table public.transactions add column if not exists transaction_type text not null default 'order';

create table if not exists public.member_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  whatsapp text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.member_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  balance bigint not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
create table if not exists public.wallet_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount bigint not null check (amount >= 20000),
  cashback bigint not null default 0,
  payment_reference text unique,
  payment_provider_total bigint,
  payment_url text,
  qr_image text,
  expires_at timestamptz,
  status text not null default 'waiting_payment' check (status in ('waiting_payment','paid','expired','failed')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  deposit_id uuid references public.wallet_deposits(id) on delete set null,
  type text not null check (type in ('deposit','cashback','purchase','refund','adjustment')),
  amount bigint not null,
  description text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists wallet_transactions_user_created_idx on public.wallet_transactions(user_id, created_at desc);
create index if not exists wallet_deposits_user_created_idx on public.wallet_deposits(user_id, created_at desc);

create or replace function public.create_member_for_auth_user()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.member_profiles(user_id, display_name, whatsapp)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name',''), coalesce(new.raw_user_meta_data->>'whatsapp',''))
  on conflict(user_id) do nothing;
  insert into public.member_wallets(user_id) values(new.id) on conflict(user_id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created_member on auth.users;
create trigger on_auth_user_created_member after insert on auth.users for each row execute function public.create_member_for_auth_user();

create or replace function public.confirm_wallet_deposit(p_deposit_id uuid, p_paid_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path=public as $$
declare d public.wallet_deposits%rowtype; bonus bigint;
begin
  select * into d from public.wallet_deposits where id=p_deposit_id for update;
  if not found then return jsonb_build_object('success',false,'reason','DEPOSIT_NOT_FOUND'); end if;
  if d.status='paid' then return jsonb_build_object('success',true,'duplicate',true); end if;
  if d.status <> 'waiting_payment' then return jsonb_build_object('success',false,'reason','INVALID_STATE'); end if;
  bonus := floor(d.amount * 0.05);
  update public.wallet_deposits set status='paid', cashback=bonus, paid_at=coalesce(p_paid_at,now()) where id=d.id;
  insert into public.member_wallets(user_id,balance) values(d.user_id,d.amount+bonus)
  on conflict(user_id) do update set balance=public.member_wallets.balance+excluded.balance, updated_at=now();
  insert into public.wallet_transactions(user_id,deposit_id,type,amount,description) values
    (d.user_id,d.id,'deposit',d.amount,'Deposit JraPay'),
    (d.user_id,d.id,'cashback',bonus,'Cashback deposit 5%');
  return jsonb_build_object('success',true,'duplicate',false,'deposit',d.amount,'cashback',bonus);
end; $$;

alter table public.member_profiles enable row level security;
alter table public.member_wallets enable row level security;
alter table public.wallet_deposits enable row level security;
alter table public.wallet_transactions enable row level security;
drop policy if exists member_profiles_select_own on public.member_profiles;
create policy member_profiles_select_own on public.member_profiles for select to authenticated using (auth.uid()=user_id);
drop policy if exists member_profiles_update_own on public.member_profiles;
create policy member_profiles_update_own on public.member_profiles for update to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
drop policy if exists member_wallets_select_own on public.member_wallets;
create policy member_wallets_select_own on public.member_wallets for select to authenticated using (auth.uid()=user_id);
drop policy if exists wallet_deposits_select_own on public.wallet_deposits;
create policy wallet_deposits_select_own on public.wallet_deposits for select to authenticated using (auth.uid()=user_id);
drop policy if exists wallet_transactions_select_own on public.wallet_transactions;
create policy wallet_transactions_select_own on public.wallet_transactions for select to authenticated using (auth.uid()=user_id);

insert into public.site_settings(setting_key,setting_value) values ('max_kingdom','1940'::jsonb),('member_discount_percent','10'::jsonb),('jrapay_cashback_percent','5'::jsonb),('jrapay_min_deposit','20000'::jsonb) on conflict(setting_key) do update set setting_value=excluded.setting_value;
notify pgrst, 'reload schema';
revoke all on function public.confirm_wallet_deposit(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.confirm_wallet_deposit(uuid, timestamptz) to service_role;

-- Wallet crediting must only be callable by the trusted server webhook.
revoke all on function public.confirm_wallet_deposit(uuid,timestamptz) from public;
revoke all on function public.confirm_wallet_deposit(uuid,timestamptz) from anon, authenticated;
grant execute on function public.confirm_wallet_deposit(uuid,timestamptz) to service_role;
