-- AJRASTORE update list 1-8
-- IMPORTANT: run against MAIN Supabase only after the RSS tables have been
-- migrated to schema rss. This does not move or alter public bot customers.

-- 1) Kingdom-specific RSS prices. Populate these values with the approved
-- price list for each product and kingdom band. NULL falls back to `price`.
alter table rss.products add column if not exists price_kd_1 bigint;
alter table rss.products add column if not exists price_kd_2 bigint;
alter table rss.products add column if not exists price_kd_3 bigint;

-- 2) Ensure the auth trigger creates member records in rss, not public.
create or replace function public.create_member_for_auth_user()
returns trigger language plpgsql security definer set search_path = public, rss as $$
begin
  insert into rss.member_profiles(user_id, display_name, whatsapp)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name',''), coalesce(new.raw_user_meta_data->>'whatsapp',''))
  on conflict(user_id) do nothing;
  insert into rss.member_wallets(user_id) values(new.id) on conflict(user_id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created_member on auth.users;
create trigger on_auth_user_created_member after insert on auth.users
for each row execute function public.create_member_for_auth_user();

-- 3) JraPay deposit confirmation writes exclusively to rss wallet tables.
create or replace function rss.confirm_wallet_deposit(p_deposit_id uuid, p_paid_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path = rss, public as $$
declare d rss.wallet_deposits%rowtype; bonus bigint;
begin
  select * into d from rss.wallet_deposits where id=p_deposit_id for update;
  if not found then return jsonb_build_object('success',false,'reason','DEPOSIT_NOT_FOUND'); end if;
  if d.status='paid' then return jsonb_build_object('success',true,'duplicate',true); end if;
  if d.status <> 'waiting_payment' then return jsonb_build_object('success',false,'reason','INVALID_STATE'); end if;
  bonus := floor(d.amount * 0.05);
  update rss.wallet_deposits set status='paid', cashback=bonus, paid_at=coalesce(p_paid_at,now()) where id=d.id;
  insert into rss.member_wallets(user_id,balance) values(d.user_id,d.amount+bonus)
  on conflict(user_id) do update set balance=rss.member_wallets.balance+excluded.balance, updated_at=now();
  insert into rss.wallet_transactions(user_id,deposit_id,type,amount,description) values
    (d.user_id,d.id,'deposit',d.amount,'Deposit JraPay'),
    (d.user_id,d.id,'cashback',bonus,'Cashback deposit 5%');
  return jsonb_build_object('success',true,'duplicate',false,'deposit',d.amount,'cashback',bonus);
end; $$;
revoke all on function rss.confirm_wallet_deposit(uuid,timestamptz) from public, anon, authenticated;
grant execute on function rss.confirm_wallet_deposit(uuid,timestamptz) to service_role;

-- 4) Atomic JraPay order debit in rss wallet, while transactions/orders remain
-- in public (the existing AJRASTORE order system).
alter table rss.wallet_transactions add column if not exists transaction_id uuid references public.transactions(id) on delete set null;
create unique index if not exists rss_wallet_transactions_purchase_tx_uidx
  on rss.wallet_transactions(transaction_id)
  where transaction_id is not null and type='purchase';

create or replace function rss.pay_order_with_jrapay(p_user_id uuid, p_transaction_id uuid)
returns jsonb language plpgsql security definer set search_path = rss, public as $$
declare
  tx public.transactions%rowtype;
  wallet rss.member_wallets%rowtype;
  existing_ledger rss.wallet_transactions%rowtype;
  confirm_result jsonb;
  new_balance bigint;
begin
  select * into tx from public.transactions where id=p_transaction_id for update;
  if not found then return jsonb_build_object('success',false,'reason','TRANSACTION_NOT_FOUND'); end if;
  if tx.member_id is distinct from p_user_id then return jsonb_build_object('success',false,'reason','NOT_TRANSACTION_OWNER'); end if;
  if tx.payment_method <> 'jrapay' then return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_METHOD'); end if;
  select * into existing_ledger from rss.wallet_transactions where transaction_id=tx.id and type='purchase' limit 1;
  if found then
    select balance into new_balance from rss.member_wallets where user_id=p_user_id;
    return jsonb_build_object('success',true,'duplicate',true,'balance',coalesce(new_balance,0));
  end if;
  if tx.payment_status <> 'waiting_payment' then return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_STATE','payment_status',tx.payment_status); end if;
  select * into wallet from rss.member_wallets where user_id=p_user_id for update;
  if not found then
    insert into rss.member_wallets(user_id,balance) values(p_user_id,0) on conflict(user_id) do nothing;
    select * into wallet from rss.member_wallets where user_id=p_user_id for update;
  end if;
  if wallet.balance < tx.total then return jsonb_build_object('success',false,'reason','INSUFFICIENT_BALANCE','balance',wallet.balance,'required',tx.total); end if;
  update rss.member_wallets set balance=balance-tx.total, updated_at=now() where user_id=p_user_id returning balance into new_balance;
  insert into rss.wallet_transactions(user_id,transaction_id,type,amount,description)
    values(p_user_id,tx.id,'purchase',-tx.total,'Pembayaran pesanan '||tx.order_number);
  confirm_result := public.confirm_transaction_paid(tx.id,now(),'jrapay',null);
  if coalesce((confirm_result->>'success')::boolean,false) is not true then
    raise exception 'Gagal mengonfirmasi transaksi JraPay: %',confirm_result;
  end if;
  return jsonb_build_object('success',true,'duplicate',false,'balance',new_balance,'transaction_id',tx.id,'queued_jobs',coalesce((confirm_result->>'queued_jobs')::integer,0));
end; $$;
revoke all on function rss.pay_order_with_jrapay(uuid,uuid) from public, anon, authenticated;
grant execute on function rss.pay_order_with_jrapay(uuid,uuid) to service_role;

notify pgrst, 'reload schema';

insert into public.site_settings(setting_key,setting_value) values ('max_kingdom','2011'::jsonb) on conflict(setting_key) do update set setting_value=excluded.setting_value;
