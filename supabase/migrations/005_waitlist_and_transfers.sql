-- ==============================================================================
-- PULSE EVENTS KE: Sold-Out Waitlist & Atomic Ticket Transfers
-- Run in Supabase SQL Editor after 004_kenya_market_and_security.sql
-- ==============================================================================

-- 1. Event Waitlist Table
create table if not exists event_waitlist (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  tier_id uuid references ticket_tiers(id) on delete cascade,
  phone text not null,
  email text,
  full_name text,
  notified boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_waitlist_event_tier on event_waitlist(event_id, tier_id);

-- 2. Ticket Transfers Audit Table
create table if not exists ticket_transfers (
  id uuid primary key default gen_random_uuid(),
  old_ticket_id uuid not null references tickets(id) on delete cascade,
  new_ticket_id uuid not null references tickets(id) on delete cascade,
  from_phone text not null,
  to_phone text not null,
  transferred_at timestamptz not null default now()
);

-- 3. Atomic Ticket Transfer Function
create or replace function transfer_ticket(
  p_old_code text,
  p_from_phone text,
  p_to_phone text,
  p_new_code text,
  p_new_hash text
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_old tickets%rowtype;
  v_new_id uuid;
  v_event_title text;
  v_tier_name text;
begin
  select * into v_old
  from tickets
  where code = upper(trim(p_old_code))
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Ticket not found.');
  end if;

  if v_old.status <> 'valid' then
    return jsonb_build_object('success', false, 'error', 'Only active unused tickets can be transferred.');
  end if;

  if right(regexp_replace(v_old.phone, '\D', '', 'g'), 9) <> right(regexp_replace(p_from_phone, '\D', '', 'g'), 9) then
    return jsonb_build_object('success', false, 'error', 'Current holder phone number does not match this ticket.');
  end if;

  update tickets
  set status = 'void'
  where id = v_old.id;

  insert into tickets (order_id, event_id, tier_id, code, hash, phone, status)
  values (v_old.order_id, v_old.event_id, v_old.tier_id, upper(trim(p_new_code)), p_new_hash, p_to_phone, 'valid')
  returning id into v_new_id;

  insert into ticket_transfers (old_ticket_id, new_ticket_id, from_phone, to_phone)
  values (v_old.id, v_new_id, v_old.phone, p_to_phone);

  select title into v_event_title from events where id = v_old.event_id;
  select name into v_tier_name from ticket_tiers where id = v_old.tier_id;

  return jsonb_build_object(
    'success', true,
    'new_code', upper(trim(p_new_code)),
    'event_title', coalesce(v_event_title, 'Pulse Event'),
    'tier_name', coalesce(v_tier_name, 'Pass')
  );
end;
$$;

alter table event_waitlist enable row level security;
alter table ticket_transfers enable row level security;

drop policy if exists "Admins manage waitlist" on event_waitlist;
create policy "Admins manage waitlist"
  on event_waitlist for all
  using (is_admin())
  with check (is_admin());

drop policy if exists "Admins view transfers" on ticket_transfers;
create policy "Admins view transfers"
  on ticket_transfers for select
  using (is_admin());
