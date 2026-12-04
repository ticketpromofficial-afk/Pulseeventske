-- ==============================================================================
-- PULSE EVENTS KE (TICKET PROMO): Phase 1 Security, RLS Hardening & Indexes
-- Run in Supabase SQL Editor after 006_organizer_sponsorships_partners.sql
-- ==============================================================================

-- 1. Prevent Privilege Escalation on profiles (block non-admin role/is_active changes)
create or replace function prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security define 
as $$
begin
  if current_setting('request.jwt.claim.role', true) = 'service_role' then
    return new;
  end if;

  if not is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Forbidden: cannot modify role directly';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'Forbidden: cannot modify active status directly';
    end if;
  end if; B m1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111

  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_privilege_escalation on profiles;
create trigger trg_prevent_profile_privilege_escalation
  before update on profiles
  for each row
  execute function prevent_profile_privilege_escalation();

-- 2. Event-Specific Staff Assignments Table (organizers & gate scanners)
create table if not exists event_staff (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null default 'scanner' check (role in ('manager', 'scanner')),
  gate_name text not null default 'Main Gate',
  invited_by uuid references profiles(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (event_id, user_id)
);

create index if not exists idx_event_staff_user on event_staff(user_id, is_active);
create index if not exists idx_event_staff_event on event_staff(event_id, is_active);

alter table event_staff enable row level security;

-- Helper function: checks if current user owns or manages an event
create or replace function is_event_manager(p_event_id uuid)
returns boolean
language sql
stable
security definer
as $$
  select is_admin() or exists (
    select 1 from events
    where id = p_event_id and organizer_id = auth.uid()
  ) or exists (
    select 1 from event_staff
    where event_id = p_event_id
      and user_id = auth.uid()
      and role = 'manager'
      and is_active = true
  );
$$;

-- Helper function: checks if current user is authorized to scan an event
create or replace function is_event_staff_member(p_event_id uuid)
returns boolean
language sql
stable
security definer
as $$
  select is_event_manager(p_event_id) or exists (
    select 1 from event_staff
    where event_id = p_event_id
      and user_id = auth.uid()
      and is_active = true
  );
$$;

-- 3. Complete & Harden RLS Policies Across All Tables

-- event_staff policies
drop policy if exists "Staff can view own assignments" on event_staff;
create policy "Staff can view own assignments"
  on event_staff for select
  using (user_id = auth.uid() or is_event_manager(event_id));

drop policy if exists "Managers manage event staff" on event_staff;
create policy "Managers manage event staff"
  on event_staff for all
  using (is_event_manager(event_id))
  with check (is_event_manager(event_id));

-- events: organizers can also view their own draft/pending events
drop policy if exists "Organizers can view own events" on events;
create policy "Organizers can view own events"
  on events for select
  using (organizer_id = auth.uid() or is_event_staff_member(id));

-- ticket_tiers: organizers can manage tiers for their own events
drop policy if exists "Organizers manage own event tiers" on ticket_tiers;
create policy "Organizers manage own event tiers"
  on ticket_tiers for all
  using (is_event_manager(event_id))
  with check (is_event_manager(event_id));

-- orders: organizers can view orders for their own events
drop policy if exists "Organizers view own event orders" on orders;
create policy "Organizers view own event orders"
  on orders for select
  using (is_event_manager(event_id) or is_admin());

-- tickets: organizers & assigned gate staff can view tickets for their events
drop policy if exists "Staff view event tickets" on tickets;
create policy "Staff view event tickets"
  on tickets for select
  using (is_event_staff_member(event_id) or is_admin());

-- promotions: organizers view/manage promotions for own events; admins all
drop policy if exists "Organizers view own promotions" on promotions;
create policy "Organizers view own promotions"
  on promotions for select
  using (is_event_manager(event_id) or is_admin());

drop policy if exists "Admins manage promotions" on promotions;
create policy "Admins manage promotions"
  on promotions for all
  using (is_admin())
  with check (is_admin());

-- affiliate_links: previously had RLS enabled with zero policies
drop policy if exists "Organizers manage own affiliates" on affiliate_links;
create policy "Organizers manage own affiliates"
  on affiliate_links for all
  using (is_event_manager(event_id) or owner_id = auth.uid() or is_admin())
  with check (is_event_manager(event_id) or is_admin());

-- promo_codes: organizers can manage promo codes scoped to their events
drop policy if exists "Organizers manage own event promo_codes" on promo_codes;
create policy "Organizers manage own event promo_codes"
  on promo_codes for all
  using (event_id is not null and is_event_manager(event_id))
  with check (event_id is not null and is_event_manager(event_id));

-- 4. High-Traffic Composite Performance Indexes
create index if not exists idx_events_organizer on events(organizer_id);
create index if not exists idx_tickets_event_status on tickets(event_id, status);
create index if not exists idx_tickets_order_status on tickets(order_id, status);
create index if not exists idx_orders_event_status on orders(event_id, status);
create index if not exists idx_orders_phone_receipt on orders(phone, mpesa_receipt);
create index if not exists idx_ticket_scans_ticket on ticket_scans(ticket_id);
create index if not exists idx_audit_logs_entity on audit_logs(entity_type, entity_id);
