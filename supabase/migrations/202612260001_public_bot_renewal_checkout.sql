-- Public multi-bot renewal checkout. Existing member renewal tables remain intact.
alter table public.bot_subscription_renewals
  drop constraint if exists bot_subscription_renewals_duration_days_check;
alter table public.bot_subscription_renewals
  add constraint bot_subscription_renewals_duration_days_check check (duration_days between 1 and 99999);

create table if not exists public.bot_renewal_packages (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  duration_days integer not null check (duration_days > 0),
  price bigint not null default 0 check (price >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.bot_renewal_packages(code,name,duration_days,price,is_active,sort_order) values
  ('1-week','1 Minggu',7,0,false,1),
  ('1-month','1 Bulan',30,25000,true,2),
  ('3-month','3 Bulan',90,75000,true,3),
  ('6-month','6 Bulan',180,130000,true,4),
  ('1-year','1 Tahun',365,200000,true,5),
  ('permanent','Permanent',9999,400000,true,6)
on conflict (code) do nothing;
create unique index if not exists bot_renewal_packages_name_key
  on public.bot_renewal_packages(lower(name));

create table if not exists public.bot_renewal_transactions (
  id uuid primary key default gen_random_uuid(),
  buyer_name text not null,
  buyer_phone text not null,
  package_id uuid references public.bot_renewal_packages(id) on delete set null,
  package_code text not null,
  package_name text not null,
  duration_days integer not null check (duration_days > 0),
  unit_price bigint not null check (unit_price >= 0),
  bot_count integer not null check (bot_count > 0),
  subtotal bigint not null check (subtotal >= 0),
  discount bigint not null default 0 check (discount >= 0),
  promo_code text,
  total bigint not null check (total > 0),
  payment_status text not null default 'waiting_payment'
    check (payment_status in ('waiting_payment','paid','expired','failed')),
  renewal_status text not null default 'pending'
    check (renewal_status in ('pending','processing','completed','partial_failed')),
  payment_reference text unique,
  payment_provider_total bigint,
  payment_url text,
  paid_at timestamptz,
  promo_recorded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.bot_renewal_transaction_bots (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.bot_renewal_transactions(id) on delete restrict,
  bot_account_id uuid not null references public.bot_accounts(id) on delete restrict,
  bot_name text not null,
  igg_id text not null,
  linked_phone text,
  expiry_before timestamptz,
  expiry_after timestamptz,
  renewal_status text not null default 'pending' check (renewal_status in ('pending','completed','failed')),
  failure_message text,
  extended_at timestamptz,
  created_at timestamptz not null default now(),
  unique(transaction_id,bot_account_id)
);

create index if not exists bot_renewal_transactions_created_idx
  on public.bot_renewal_transactions(created_at desc);
create index if not exists bot_renewal_transactions_payment_idx
  on public.bot_renewal_transactions(payment_reference);
create index if not exists bot_renewal_transaction_bots_transaction_idx
  on public.bot_renewal_transaction_bots(transaction_id,created_at);
create index if not exists bot_renewal_transaction_bots_bot_idx
  on public.bot_renewal_transaction_bots(bot_account_id,created_at desc);

alter table public.bot_renewal_packages enable row level security;
alter table public.bot_renewal_transactions enable row level security;
alter table public.bot_renewal_transaction_bots enable row level security;
revoke all on public.bot_renewal_packages,public.bot_renewal_transactions,public.bot_renewal_transaction_bots from anon,authenticated;
grant all on public.bot_renewal_packages,public.bot_renewal_transactions,public.bot_renewal_transaction_bots to service_role;

create or replace function public.confirm_bot_renewal_transaction_paid(
  p_transaction_id uuid,
  p_paid_at timestamptz default now()
) returns jsonb language plpgsql security definer
set search_path = public,rss,pg_temp as $$
declare
  purchase public.bot_renewal_transactions%rowtype;
  purchase_bot public.bot_renewal_transaction_bots%rowtype;
  bot public.bot_accounts%rowtype;
  paid_time timestamptz := coalesce(p_paid_at,now());
  base_time timestamptz;
  next_expiry timestamptz;
  failed_count integer := 0;
begin
  select * into purchase from public.bot_renewal_transactions where id=p_transaction_id for update;
  if not found then return jsonb_build_object('success',false,'reason','TRANSACTION_NOT_FOUND'); end if;
  paid_time := case when purchase.payment_status='paid' then coalesce(purchase.paid_at,p_paid_at,now()) else coalesce(p_paid_at,now()) end;
  if purchase.renewal_status='completed' then
    return jsonb_build_object('success',true,'duplicate',true,'renewal_status','completed');
  end if;
  if purchase.payment_status not in ('waiting_payment','paid') then
    return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_STATE','payment_status',purchase.payment_status);
  end if;

  if purchase.payment_status='waiting_payment' then
    update public.bot_renewal_transactions
      set payment_status='paid',paid_at=paid_time,renewal_status='processing',updated_at=now()
      where id=purchase.id;
    if purchase.promo_code is not null and purchase.promo_recorded_at is null then
      update rss.promo_codes set usage_count=coalesce(usage_count,0)+1 where code=purchase.promo_code;
      update public.bot_renewal_transactions set promo_recorded_at=now() where id=purchase.id;
    end if;
  else
    update public.bot_renewal_transactions set renewal_status='processing',updated_at=now() where id=purchase.id;
  end if;

  for purchase_bot in
    select * from public.bot_renewal_transaction_bots
     where transaction_id=purchase.id and renewal_status<>'completed'
     order by created_at,id for update
  loop
    begin
      select * into bot from public.bot_accounts where id=purchase_bot.bot_account_id for update;
      if not found then raise exception 'BOT_NOT_FOUND'; end if;

      base_time := case when bot.expired_at is not null and bot.expired_at > paid_time then bot.expired_at else paid_time end;
      next_expiry := base_time + (purchase.duration_days * interval '1 day');
      update public.bot_accounts set expired_at=next_expiry,status='active' where id=bot.id;
      update public.bot_renewal_transaction_bots
        set expiry_before=bot.expired_at,expiry_after=next_expiry,renewal_status='completed',
            failure_message=null,extended_at=paid_time
        where id=purchase_bot.id;
    exception when others then
      update public.bot_renewal_transaction_bots
        set renewal_status='failed',failure_message=left(sqlerrm,500)
        where id=purchase_bot.id;
    end;
  end loop;

  select count(*) into failed_count from public.bot_renewal_transaction_bots
    where transaction_id=purchase.id and renewal_status<>'completed';
  if failed_count=0 then
    update public.bot_renewal_transactions set renewal_status='completed',updated_at=now() where id=purchase.id;
    return jsonb_build_object('success',true,'duplicate',false,'renewal_status','completed');
  end if;
  update public.bot_renewal_transactions set renewal_status='partial_failed',updated_at=now() where id=purchase.id;
  return jsonb_build_object('success',false,'retryable',true,'reason','PARTIAL_RENEWAL','renewal_status','partial_failed');
end;
$$;

revoke all on function public.confirm_bot_renewal_transaction_paid(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.confirm_bot_renewal_transaction_paid(uuid,timestamptz) to service_role;
