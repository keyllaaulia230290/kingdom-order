-- Additive, idempotent payment ledger for member-owned Bot Bank/Farm renewals.
create table if not exists public.bot_subscription_renewals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  bot_account_id uuid not null references public.bot_accounts(id) on delete restrict,
  package_name text not null,
  duration_days integer not null check (duration_days between 30 and 99999),
  amount bigint not null check (amount > 0),
  payment_status text not null default 'waiting_payment' check (payment_status in ('waiting_payment','paid','expired','failed')),
  payment_reference text unique,
  payment_provider_total bigint,
  payment_url text,
  promo_code text,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bot_subscription_renewals_user_created_idx on public.bot_subscription_renewals(user_id,created_at desc);
create index if not exists bot_subscription_renewals_bot_created_idx on public.bot_subscription_renewals(bot_account_id,created_at desc);
alter table public.bot_subscription_renewals enable row level security;
revoke all on public.bot_subscription_renewals from anon, authenticated;
grant all on public.bot_subscription_renewals to service_role;

insert into rss.site_settings (setting_key,setting_value) values
  ('member_discount_percent','15'::jsonb),
  ('deposit_cashback_percent','10'::jsonb)
on conflict (setting_key) do update set setting_value=excluded.setting_value,updated_at=now();

create or replace function rss.confirm_wallet_deposit(p_deposit_id uuid,p_paid_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path=rss,public,pg_temp as $
declare d rss.wallet_deposits%rowtype; bonus bigint;
begin
  select * into d from rss.wallet_deposits where id=p_deposit_id for update;
  if not found then return jsonb_build_object('success',false,'reason','DEPOSIT_NOT_FOUND'); end if;
  if d.status='paid' then return jsonb_build_object('success',true,'duplicate',true,'deposit',d.amount,'cashback',d.cashback); end if;
  if d.status<>'waiting_payment' then return jsonb_build_object('success',false,'reason','INVALID_STATE'); end if;
  bonus:=coalesce(d.cashback,floor(d.amount*0.10));
  update rss.wallet_deposits set status='paid',cashback=bonus,paid_at=coalesce(p_paid_at,now()) where id=d.id;
  update rss.member_wallets set balance=balance+d.amount+bonus,updated_at=now() where user_id=d.user_id;
  if not found then insert into rss.member_wallets(user_id,balance) values(d.user_id,d.amount+bonus); end if;
  insert into rss.wallet_transactions(user_id,deposit_id,type,amount,description) values
    (d.user_id,d.id,'deposit',d.amount,'Deposit JraPay'),
    (d.user_id,d.id,'cashback',bonus,'Cashback deposit 10%');
  return jsonb_build_object('success',true,'duplicate',false,'deposit',d.amount,'cashback',bonus,'cashback_percent',10);
end; $;
revoke all on function rss.confirm_wallet_deposit(uuid,timestamptz) from public,anon,authenticated;
grant execute on function rss.confirm_wallet_deposit(uuid,timestamptz) to service_role;
create or replace function public.confirm_bot_subscription_renewal_paid(p_renewal_id uuid,p_paid_at timestamptz)
returns jsonb language plpgsql security definer set search_path=public as $$
declare renewal public.bot_subscription_renewals%rowtype; bot public.bot_accounts%rowtype; base_time timestamptz; new_expiry timestamptz;
begin
  select * into renewal from public.bot_subscription_renewals where id=p_renewal_id for update;
  if not found then return jsonb_build_object('success',false,'reason','RENEWAL_NOT_FOUND'); end if;
  if renewal.payment_status='paid' then return jsonb_build_object('success',true,'duplicate',true); end if;
  if renewal.payment_status not in ('waiting_payment','expired','failed') then return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_STATE'); end if;
  select * into bot from public.bot_accounts where id=renewal.bot_account_id for update;
  if not found then return jsonb_build_object('success',false,'reason','BOT_NOT_FOUND'); end if;
  base_time:=case when bot.expired_at>p_paid_at then bot.expired_at else p_paid_at end;
  new_expiry:=base_time+(renewal.duration_days * interval '1 day');
  update public.bot_accounts set expired_at=new_expiry,status='active' where id=bot.id;
  update public.bot_subscription_renewals set payment_status='paid',paid_at=p_paid_at,updated_at=now() where id=renewal.id;
  if renewal.promo_code is not null then
    update rss.promo_codes set usage_count=coalesce(usage_count,0)+1 where code=renewal.promo_code;
  end if;
  return jsonb_build_object('success',true,'duplicate',false,'expired_at',new_expiry);
end; $$;
revoke all on function public.confirm_bot_subscription_renewal_paid(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.confirm_bot_subscription_renewal_paid(uuid,timestamptz) to service_role;
