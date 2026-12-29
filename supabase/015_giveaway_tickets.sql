begin;

-- Check before applying. Resolve any conflicts with the data owner.
select lower(btrim(ticket_number)), count(*) from public.giveaway_tickets
group by 1 having count(*) > 1;

create unique index if not exists giveaway_ticket_number_unique
on public.giveaway_tickets (lower(btrim(ticket_number)));

create or replace function public.add_giveaway_tickets(entries jsonb)
returns table(ticket_number text)
language sql security invoker set search_path = public as $$
  insert into public.giveaway_tickets as t(ticket_number,participant_name,whatsapp)
  select e.ticket_number,e.participant_name,e.whatsapp
  from jsonb_to_recordset(entries) as e(ticket_number text, participant_name text, whatsapp text)
  on conflict do nothing
  returning t.ticket_number;
$$;

create or replace function public.search_giveaway_tickets(term text)
returns table(id uuid,ticket_number text,participant_name text,whatsapp text,created_at timestamptz)
language sql stable security invoker set search_path = public as $$
  with masked as (
    select t.id, t.ticket_number, t.created_at,
      left(btrim(t.participant_name), least(3, greatest(0,length(btrim(t.participant_name))-2))) || '***' as display_name,
      regexp_replace(t.whatsapp, '[^0-9]', '', 'g') as digits
    from public.giveaway_tickets t
  )
  select m.id,m.ticket_number,m.display_name,
    case when length(digits) < 10 then '****'
         else left(digits,4) || '****' || right(digits,4) end,
    m.created_at
  from masked m
  where term = '' or strpos(lower(m.ticket_number),lower(term)) > 0
     or strpos(lower(m.display_name),lower(term)) > 0;
$$;

revoke execute on function public.add_giveaway_tickets(jsonb), public.search_giveaway_tickets(text) from public, anon, authenticated;
grant execute on function public.add_giveaway_tickets(jsonb), public.search_giveaway_tickets(text) to service_role;
commit;
