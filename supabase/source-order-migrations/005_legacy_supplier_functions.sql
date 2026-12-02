-- AJRASTORE supplier automation RPCs and key lifecycle.
-- Run after 001_supplier_automation.sql in Supabase SQL Editor.
-- This migration is designed to be re-runnable.

-- Allow historical supplier keys to remain while only one active key exists per product.
alter table public.supplier_keys drop constraint if exists supplier_keys_product_code_key;
create unique index if not exists supplier_keys_one_active_per_product
  on public.supplier_keys(product_code) where is_active = true;

create table if not exists public.supplier_key_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  supplier_key_id uuid not null references public.supplier_keys(id),
  product_code text not null,
  state text not null default 'RESERVED' check (state in ('RESERVED','CONSUMED','RELEASED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.supplier_key_reservations enable row level security;

create or replace function public.claim_supplier_job()
returns setof public.supplier_jobs
language sql
security definer
set search_path = public
as $$
  with next_job as (
    select id
    from public.supplier_jobs
    where state = 'QUEUED'
    order by created_at asc
    limit 1
    for update skip locked
  )
  update public.supplier_jobs j
  set state = 'PROCESSING', locked_at = now(), updated_at = now()
  from next_job n
  where j.id = n.id
  returning j.*;
$$;

create or replace function public.recover_stale_supplier_jobs()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare recovered_count integer;
begin
  with recovered as (
    update public.supplier_jobs j
    set state = 'QUEUED', locked_at = null,
        error_message = 'Recovered safely: supplier submission had not started.',
        updated_at = now()
    from public.orders o
    join public.transactions t on t.id = o.transaction_id
    where j.order_id = o.id
      and j.state = 'PROCESSING'
      and j.locked_at < now() - interval '30 minutes'
      and o.delivery_status = 'queued'
      and o.supplier_status = 'QUEUED'
      and o.supplier_order_id is null
      and t.payment_status = 'paid'
    returning j.id
  )
  select count(*) into recovered_count from recovered;
  return recovered_count;
end;
$$;

create or replace function public.reserve_supplier_key(
  p_order_id uuid,
  p_product_code text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_reservation public.supplier_key_reservations%rowtype;
  selected_key public.supplier_keys%rowtype;
  new_used integer;
begin
  select * into existing_reservation
  from public.supplier_key_reservations
  where order_id = p_order_id
  for update;

  if found then
    return jsonb_build_object(
      'success', false,
      'reason', 'RESERVATION_ALREADY_EXISTS',
      'state', existing_reservation.state
    );
  end if;

  select * into selected_key
  from public.supplier_keys
  where product_code = p_product_code
    and is_active = true
    and used_uses < max_uses
  order by created_at desc
  limit 1
  for update;

  if not found then
    return jsonb_build_object('success', false, 'reason', 'KEY_UNAVAILABLE');
  end if;

  insert into public.supplier_key_reservations(order_id, supplier_key_id, product_code)
  values (p_order_id, selected_key.id, p_product_code);

  new_used := selected_key.used_uses + 1;
  update public.supplier_keys
  set used_uses = new_used,
      is_active = (new_used < max_uses),
      updated_at = now()
  where id = selected_key.id;

  return jsonb_build_object(
    'success', true,
    'product_code', p_product_code,
    'supplier_key_id', selected_key.id,
    'remaining_uses', greatest(selected_key.max_uses - new_used, 0)
  );
end;
$$;

create or replace function public.finish_supplier_reservation(
  p_order_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  reservation public.supplier_key_reservations%rowtype;
  key_row public.supplier_keys%rowtype;
  new_used integer;
begin
  if p_action not in ('CONSUMED', 'RELEASED') then
    return jsonb_build_object('success', false, 'reason', 'INVALID_ACTION');
  end if;

  select * into reservation
  from public.supplier_key_reservations
  where order_id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'reason', 'NOT_FOUND');
  end if;

  if reservation.state <> 'RESERVED' then
    return jsonb_build_object('success', false, 'reason', 'ALREADY_FINISHED', 'state', reservation.state);
  end if;

  if p_action = 'RELEASED' then
    select * into key_row
    from public.supplier_keys
    where id = reservation.supplier_key_id
    for update;

    if not found then
      return jsonb_build_object('success', false, 'reason', 'KEY_NOT_FOUND');
    end if;

    new_used := greatest(key_row.used_uses - 1, 0);
    update public.supplier_keys
    set used_uses = new_used,
        is_active = (new_used < max_uses),
        updated_at = now()
    where id = key_row.id;
  end if;

  update public.supplier_key_reservations
  set state = p_action, updated_at = now()
  where id = reservation.id;

  return jsonb_build_object('success', true, 'state', p_action);
end;
$$;

create or replace function public.rotate_supplier_key(
  p_product_code text,
  p_key_ciphertext text,
  p_old_fingerprint text,
  p_expected_old_key_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  old_key public.supplier_keys%rowtype;
  new_key public.supplier_keys%rowtype;
begin
  select * into old_key
  from public.supplier_keys
  where product_code = p_product_code
  order by created_at desc
  limit 1
  for update;

  if found then
    if p_expected_old_key_id is distinct from old_key.id then
      return jsonb_build_object('success', false, 'reason', 'LATEST_KEY_CHANGED');
    end if;

    insert into public.supplier_key_history(product_code, key_fingerprint, max_uses, used_uses, retired_at)
    values (old_key.product_code, coalesce(p_old_fingerprint, 'UNAVAILABLE'), old_key.max_uses, old_key.used_uses, now());

    update public.supplier_keys
    set is_active = false, updated_at = now()
    where id = old_key.id;
  elsif p_expected_old_key_id is not null then
    return jsonb_build_object('success', false, 'reason', 'LATEST_KEY_NOT_FOUND');
  end if;

  insert into public.supplier_keys(product_code, key_ciphertext, max_uses, used_uses, is_active)
  values (p_product_code, p_key_ciphertext, 10, 0, true)
  returning * into new_key;

  return jsonb_build_object('success', true, 'id', new_key.id, 'product_code', new_key.product_code);
end;
$$;

revoke all on function public.claim_supplier_job() from public;
revoke all on function public.recover_stale_supplier_jobs() from public;
revoke all on function public.reserve_supplier_key(uuid, text) from public;
revoke all on function public.finish_supplier_reservation(uuid, text) from public;
revoke all on function public.rotate_supplier_key(text, text, text, uuid) from public;

grant execute on function public.claim_supplier_job() to service_role;
grant execute on function public.recover_stale_supplier_jobs() to service_role;
grant execute on function public.reserve_supplier_key(uuid, text) to service_role;
grant execute on function public.finish_supplier_reservation(uuid, text) to service_role;
grant execute on function public.rotate_supplier_key(text, text, text, uuid) to service_role;

create index if not exists supplier_key_reservations_state_idx
  on public.supplier_key_reservations(state, created_at);
