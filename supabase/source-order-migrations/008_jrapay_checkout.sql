-- AJRASTORE: JraPay checkout, atomic wallet debit + normal supplier queue.
-- Run after 005_master_system_upgrade.sql and 006_member_jrapay.sql.
alter table public.transactions add column if not exists payment_method text not null default 'qris';
do $$ begin
  alter table public.transactions add constraint transactions_payment_method_check check (payment_method in ('qris','jrapay')) not valid;
exception when duplicate_object then null; end $$;
alter table public.wallet_transactions add column if not exists transaction_id uuid references public.transactions(id) on delete set null;
create unique index if not exists wallet_transactions_purchase_transaction_uidx on public.wallet_transactions(transaction_id) where transaction_id is not null and type = 'purchase';

create or replace function public.pay_order_with_jrapay(p_user_id uuid, p_transaction_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  tx public.transactions%rowtype;
  wallet public.member_wallets%rowtype;
  existing_ledger public.wallet_transactions%rowtype;
  confirm_result jsonb;
  new_balance bigint;
begin
  select * into tx from public.transactions where id = p_transaction_id for update;
  if not found then return jsonb_build_object('success',false,'reason','TRANSACTION_NOT_FOUND'); end if;
  if tx.member_id is distinct from p_user_id then return jsonb_build_object('success',false,'reason','NOT_TRANSACTION_OWNER'); end if;
  if tx.payment_method <> 'jrapay' then return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_METHOD'); end if;
  select * into existing_ledger from public.wallet_transactions where transaction_id = tx.id and type = 'purchase' limit 1;
  if found then
    select balance into new_balance from public.member_wallets where user_id = p_user_id;
    return jsonb_build_object('success',true,'duplicate',true,'balance',coalesce(new_balance,0));
  end if;
  if tx.payment_status <> 'waiting_payment' then return jsonb_build_object('success',false,'reason','INVALID_PAYMENT_STATE','payment_status',tx.payment_status); end if;
  select * into wallet from public.member_wallets where user_id = p_user_id for update;
  if not found then
    insert into public.member_wallets(user_id,balance) values(p_user_id,0) on conflict(user_id) do nothing;
    select * into wallet from public.member_wallets where user_id = p_user_id for update;
  end if;
  if wallet.balance < tx.total then return jsonb_build_object('success',false,'reason','INSUFFICIENT_BALANCE','balance',wallet.balance,'required',tx.total); end if;
  update public.member_wallets set balance = balance - tx.total, updated_at = now() where user_id = p_user_id returning balance into new_balance;
  insert into public.wallet_transactions(user_id,transaction_id,type,amount,description) values(p_user_id,tx.id,'purchase',-tx.total,'Pembayaran pesanan ' || tx.order_number);
  confirm_result := public.confirm_transaction_paid(tx.id, now(), 'jrapay', null);
  if coalesce((confirm_result->>'success')::boolean,false) is not true then raise exception 'Gagal mengonfirmasi transaksi JraPay: %', confirm_result; end if;
  return jsonb_build_object('success',true,'duplicate',false,'balance',new_balance,'transaction_id',tx.id,'queued_jobs',coalesce((confirm_result->>'queued_jobs')::integer,0));
end; $$;
revoke all on function public.pay_order_with_jrapay(uuid,uuid) from public, anon, authenticated;
grant execute on function public.pay_order_with_jrapay(uuid,uuid) to service_role;
notify pgrst, 'reload schema';
