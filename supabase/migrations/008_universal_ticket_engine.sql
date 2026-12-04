-- ==============================================================================
-- PULSE EVENTS KE (TICKET PROMO): Phase 2 Universal Ticket Engine & Multi-Tier Orders
-- Run in Supabase SQL Editor after 007_security_rls_and_indexes.sql
-- ==============================================================================

-- 1. Extend Events for Universal Event Formats (In-Person, Online, Hybrid, Transport, Multi-Day)
alter table events
  add column if not exists event_format text not null default 'in_person'
    check (event_format in ('in_person', 'online', 'hybrid')),
  add column if not exists stream_url text,
  add column if not exists event_config jsonb not null default '{}'::jsonb;

-- 2. Extend Ticket Tiers for Universal Configurable Rules
alter table ticket_tiers
  add column if not exists tier_type text not null default 'general'
    check (tier_type in ('general', 'vip', 'early_bird', 'group', 'reserved_seat', 'multi_day', 'transport', 'online')),
  add column if not exists tickets_per_unit integer not null default 1 check (tickets_per_unit >= 1),
  add column if not exists min_quantity integer not null default 1 check (min_quantity >= 1),
  add column if not exists max_quantity integer not null default 20 check (max_quantity >= 1),
  add column if not exists max_scans integer not null default 1 check (max_scans >= 1),
  add column if not exists valid_days text[] not null default '{}',
  add column if not exists seating_zone text,
  add column if not exists group_discount_min_qty integer,
  add column if not exists group_discount_pct integer not null default 0 check (group_discount_pct between 0 and 90);

-- 3. Relax Orders Quantity Cap & Add Order Line Items for Multi-Tier Cart Checkout
alter table orders drop constraint if exists orders_quantity_check;
alter table orders alter column quantity type integer;
alter table orders add constraint orders_quantity_check check (quantity >= 1);

create table if not exists order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  tier_id uuid not null references ticket_tiers(id) on delete cascade,
  quantity integer not null check (quantity >= 1),
  unit_price_kes integer not null check (unit_price_kes >= 0),
  discount_kes integer not null default 0 check (discount_kes >= 0),
  line_total_kes integer not null check (line_total_kes >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_order on order_items(order_id);
create index if not exists idx_order_items_tier on order_items(tier_id);

alter table order_items enable row level security;

drop policy if exists "Buyers and managers view order items" on order_items;
create policy "Buyers and managers view order items"
  on order_items for select
  using (
    exists (
      select 1 from orders o
      where o.id = order_items.order_id
        and (o.buyer_id = auth.uid() or is_event_manager(o.event_id) or is_admin())
    )
  );

-- 4. Extend Tickets for Universal Entitlements (Multi-Day, Seating, Attendee Info)
alter table tickets
  add column if not exists scans_used integer not null default 0 check (scans_used >= 0),
  add column if not exists max_scans integer not null default 1 check (max_scans >= 1),
  add column if not exists attendee_name text,
  add column if not exists attendee_email text,
  add column if not exists seat_label text,
  add column if not exists metadata jsonb not null default '{}'::jsonb;

-- 5. Atomic Multi-Tier Reservation RPC (deadlock-safe sorted locking)
create or replace function reserve_order_items(
  p_items jsonb
)
returns boolean
language plpgsql
security definer
as $$
declare
  v_item record;
  v_tier ticket_tiers%rowtype;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    return false;
  end if;

  for v_item in
    select
      (elem->>'tier_id')::uuid as tier_id,
      sum(greatest(1, (elem->>'quantity')::int)) as qty
    from jsonb_array_elements(p_items) as elem
    group by (elem->>'tier_id')::uuid
    order by (elem->>'tier_id')::uuid
  loop
    select * into v_tier
    from ticket_tiers
    where id = v_item.tier_id
    for update;

    if not found then
      return false;
    end if;

    if (v_tier.capacity - v_tier.sold - v_tier.reserved) < v_item.qty then
      return false;
    end if;

    update ticket_tiers
    set reserved = reserved + v_item.qty
    where id = v_item.tier_id;
  end loop;

  return true;
end;
$$;

-- Release multi-tier order items safely
create or replace function release_order_items_reservation(
  p_order_id uuid
)
returns void
language plpgsql
security definer
as $$
declare
  v_order orders%rowtype;
  v_item record;
  v_has_items boolean := false;
begin
  select * into v_order from orders where id = p_order_id;
  if not found then return; end if;

  for v_item in
    select tier_id, sum(quantity) as qty
    from order_items
    where order_id = p_order_id
    group by tier_id
  loop
    v_has_items := true;
    update ticket_tiers
    set reserved = greatest(0, reserved - v_item.qty)
    where id = v_item.tier_id;
  end loop;

  if not v_has_items and v_order.order_type = 'ticket' and v_order.tier_id is not null then
    update ticket_tiers
    set reserved = greatest(0, reserved - v_order.quantity)
    where id = v_order.tier_id;
  end if;
end;
$$;

-- Update release_reservation to support multi-tier order_items
create or replace function release_reservation(
  p_checkout_request_id text
)
returns boolean
language plpgsql
security definer
as $$
declare
  v_order orders%rowtype;
begin
  select * into v_order
  from orders
  where checkout_request_id = p_checkout_request_id
  for update;

  if not found or v_order.status = 'paid' then
    return false;
  end if;

  update orders
  set status = 'failed'
  where id = v_order.id;

  perform release_order_items_reservation(v_order.id);
  return true;
end;
$$;

-- Update expire_stale_orders to support multi-tier order_items
create or replace function expire_stale_orders()
returns int
language plpgsql
security definer
as $$
declare
  v_count int := 0;
  r record;
begin
  for r in
    select id
    from orders
    where status = 'pending' and expires_at < now()
    for update
  loop
    update orders set status = 'expired' where id = r.id;
    perform release_order_items_reservation(r.id);
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
