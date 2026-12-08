-- ==============================================================================
-- TICKETPROM: Fan-to-Platform Ticket Resale/Buyback (up to 120%, 5% + 5% Fee)
-- & Instant Ticket Gifting
-- Run in Supabase SQL Editor after 018_seed_30_kenya_events.sql
-- ==============================================================================

-- 1. Extend ticket_status enum with 'listed_resale'
do $$ begin
  alter type ticket_status add value if not exists 'listed_resale';
exception
  when duplicate_object then null;
end $$;

-- 2. Extend Orders & Tickets for Gifting Metadata
alter table orders
  add column if not exists is_gift boolean not null default false,
  add column if not exists gift_recipient_name text,
  add column if not exists gift_recipient_phone text,
  add column if not exists gift_recipient_email text,
  add column if not exists gift_message text;

alter table tickets
  add column if not exists is_gift boolean not null default false,
  add column if not exists gifted_by_name text,
  add column if not exists gift_message text,
  add column if not exists gift_claimed_at timestamptz;

-- 3. Ticket Resale & Buyback Submissions Table (TicketProm + External Platforms)
create table if not exists ticket_resale_listings (
  id uuid primary key default gen_random_uuid(),
  ticket_source text not null check (ticket_source in ('ticketprom', 'external')),
  ticket_id uuid unique references tickets(id) on delete set null,
  event_id uuid references events(id) on delete set null,
  tier_id uuid references ticket_tiers(id) on delete set null,
  external_platform text,
  external_event_title text,
  external_event_date text,
  external_venue text,
  external_tier_name text,
  external_ticket_ref text,
  proof_url text,
  seller_name text,
  seller_phone text not null,
  seller_payout_phone text not null,
  seller_email text,
  original_price_kes integer not null check (original_price_kes > 0),
  asking_price_kes integer not null check (asking_price_kes > 0),
  seller_fee_kes integer not null default 0 check (seller_fee_kes >= 0),
  buyer_fee_kes integer not null default 0 check (buyer_fee_kes >= 0),
  seller_net_kes integer not null check (seller_net_kes >= 0),
  buyer_total_kes integer not null check (buyer_total_kes >= 0),
  status text not null default 'pending_review'
    check (status in ('pending_review', 'approved_buyback', 'active', 'reserved', 'sold', 'rejected', 'cancelled')),
  admin_notes text,
  payout_status text not null default 'pending'
    check (payout_status in ('pending', 'processing', 'paid')),
  payout_reference text,
  paid_at timestamptz,
  reserved_by_order_id uuid references orders(id) on delete set null,
  reserved_until timestamptz,
  buyer_phone text,
  buyer_email text,
  sold_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_resale_status_created on ticket_resale_listings(status, created_at desc);
create index if not exists idx_resale_seller_phone on ticket_resale_listings(seller_phone);
create index if not exists idx_resale_event on ticket_resale_listings(event_id, status);

alter table ticket_resale_listings enable row level security;

drop policy if exists "Admins manage resale listings" on ticket_resale_listings;
create policy "Admins manage resale listings"
  on ticket_resale_listings for all
  using (is_admin())
  with check (is_admin());

-- 4. Link Orders to Resale Listings & Allow order_type = 'resale'
alter table orders
  add column if not exists resale_listing_id uuid references ticket_resale_listings(id) on delete set null;

alter table orders drop constraint if exists orders_order_type_check;
alter table orders
  add constraint orders_order_type_check
  check (order_type in ('ticket', 'promotion', 'sponsorship', 'resale'));

-- 5. Atomic Submit Internal TicketProm Ticket for Platform Buyback / Resale
create or replace function submit_internal_resale(
  p_ticket_code text,
  p_holder_phone text,
  p_payout_phone text,
  p_asking_price_kes integer,
  p_seller_name text default null,
  p_seller_email text default null
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_ticket tickets%rowtype;
  v_tier ticket_tiers%rowtype;
  v_event events%rowtype;
  v_max_allowed integer;
  v_seller_fee integer;
  v_buyer_fee integer;
  v_seller_net integer;
  v_buyer_total integer;
  v_listing_id uuid;
begin
  select * into v_ticket
  from tickets
  where code = upper(trim(p_ticket_code))
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Ticket not found.');
  end if;

  if v_ticket.status <> 'valid' then
    return jsonb_build_object('success', false, 'error', 'Only active unused tickets can be submitted for resale.');
  end if;

  if right(regexp_replace(v_ticket.phone, '\D', '', 'g'), 9) <> right(regexp_replace(p_holder_phone, '\D', '', 'g'), 9) then
    return jsonb_build_object('success', false, 'error', 'Holder phone number does not match this ticket.');
  end if;

  select * into v_tier from ticket_tiers where id = v_ticket.tier_id;
  select * into v_event from events where id = v_ticket.event_id;

  if not found or v_tier.price_kes <= 0 then
    return jsonb_build_object('success', false, 'error', 'Complimentary or 0 KES passes cannot be resold.');
  end if;

  v_max_allowed := ceil(v_tier.price_kes * 1.20)::integer;
  if p_asking_price_kes < 1 or p_asking_price_kes > v_max_allowed then
    return jsonb_build_object(
      'success', false,
      'error', format('Asking price must be between KES 1 and KES %s (120%% max of original price).', v_max_allowed)
    );
  end if;

  v_seller_fee := round(p_asking_price_kes * 0.05)::integer;
  v_buyer_fee := round(p_asking_price_kes * 0.05)::integer;
  v_seller_net := greatest(0, p_asking_price_kes - v_seller_fee);
  v_buyer_total := p_asking_price_kes + v_buyer_fee;

  update tickets
  set status = 'listed_resale'
  where id = v_ticket.id;

  insert into ticket_resale_listings (
    ticket_source, ticket_id, event_id, tier_id,
    seller_name, seller_phone, seller_payout_phone, seller_email,
    original_price_kes, asking_price_kes, seller_fee_kes, buyer_fee_kes,
    seller_net_kes, buyer_total_kes, status
  )
  values (
    'ticketprom', v_ticket.id, v_ticket.event_id, v_ticket.tier_id,
    nullif(trim(coalesce(p_seller_name, '')), ''),
    p_holder_phone,
    p_payout_phone,
    nullif(trim(coalesce(p_seller_email, '')), ''),
    v_tier.price_kes, p_asking_price_kes, v_seller_fee, v_buyer_fee,
    v_seller_net, v_buyer_total, 'pending_review'
  )
  returning id into v_listing_id;

  return jsonb_build_object(
    'success', true,
    'listing_id', v_listing_id,
    'event_title', coalesce(v_event.title, 'TicketProm Event'),
    'tier_name', coalesce(v_tier.name, 'Pass'),
    'original_price_kes', v_tier.price_kes,
    'asking_price_kes', p_asking_price_kes,
    'seller_fee_kes', v_seller_fee,
    'buyer_fee_kes', v_buyer_fee,
    'seller_net_kes', v_seller_net,
    'buyer_total_kes', v_buyer_total
  );
end;
$$;

-- 6. Atomic Cancel Resale Listing (restores TicketProm ticket back to valid)
create or replace function cancel_ticket_resale(
  p_listing_id uuid,
  p_holder_phone text
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_listing ticket_resale_listings%rowtype;
begin
  select * into v_listing
  from ticket_resale_listings
  where id = p_listing_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Resale listing not found.');
  end if;

  if right(regexp_replace(v_listing.seller_phone, '\D', '', 'g'), 9) <> right(regexp_replace(p_holder_phone, '\D', '', 'g'), 9) then
    return jsonb_build_object('success', false, 'error', 'Phone number does not match this listing.');
  end if;

  if v_listing.status not in ('pending_review', 'active') then
    return jsonb_build_object('success', false, 'error', 'This listing can no longer be cancelled.');
  end if;

  update ticket_resale_listings
  set status = 'cancelled',
      updated_at = now()
  where id = v_listing.id;

  if v_listing.ticket_source = 'ticketprom' and v_listing.ticket_id is not null then
    update tickets
    set status = 'valid'
    where id = v_listing.ticket_id
      and status = 'listed_resale';
  end if;

  return jsonb_build_object('success', true, 'listing_id', v_listing.id);
end;
$$;

-- 7. Atomic Confirm Resale Purchase (voids old internal QR & mints buyer pass)
create or replace function confirm_resale_purchase(
  p_checkout_request_id text,
  p_receipt_number text,
  p_paid_amount integer,
  p_new_code text,
  p_new_hash text
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_order orders%rowtype;
  v_listing ticket_resale_listings%rowtype;
  v_old_ticket tickets%rowtype;
  v_new_ticket_id uuid;
  v_event_title text;
  v_tier_name text;
begin
  select * into v_order
  from orders
  where checkout_request_id = p_checkout_request_id
  for update;

  if not found or v_order.order_type <> 'resale' or v_order.resale_listing_id is null then
    return jsonb_build_object('success', false, 'error', 'Resale order not found.');
  end if;

  select * into v_listing
  from ticket_resale_listings
  where id = v_order.resale_listing_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Resale listing not found.');
  end if;

  if v_order.status = 'paid' and v_listing.status = 'sold' then
    return jsonb_build_object(
      'success', true,
      'already_paid', true,
      'order_id', v_order.id,
      'listing_id', v_listing.id
    );
  end if;

  if v_order.amount_kes <> p_paid_amount then
    return jsonb_build_object('success', false, 'error', 'Payment amount mismatch.');
  end if;

  update orders
  set status = 'paid',
      mpesa_receipt = p_receipt_number
  where id = v_order.id;

  update ticket_resale_listings
  set status = 'sold',
      buyer_phone = v_order.phone,
      buyer_email = v_order.buyer_email,
      sold_at = now(),
      updated_at = now()
  where id = v_listing.id;

  if v_listing.ticket_source = 'ticketprom' and v_listing.ticket_id is not null then
    select * into v_old_ticket from tickets where id = v_listing.ticket_id for update;
    if found then
      update tickets set status = 'void' where id = v_old_ticket.id;

      insert into tickets (
        order_id, event_id, tier_id, code, hash, phone, status,
        max_scans, attendee_name, attendee_email, seat_label
      )
      values (
        v_order.id, v_old_ticket.event_id, v_old_ticket.tier_id,
        upper(trim(p_new_code)), p_new_hash, v_order.phone, 'valid',
        coalesce(v_old_ticket.max_scans, 1), v_order.buyer_name, v_order.buyer_email, v_old_ticket.seat_label
      )
      returning id into v_new_ticket_id;
    end if;
  elsif v_listing.event_id is not null and v_listing.tier_id is not null then
    insert into tickets (
      order_id, event_id, tier_id, code, hash, phone, status,
      attendee_name, attendee_email
    )
    values (
      v_order.id, v_listing.event_id, v_listing.tier_id,
      upper(trim(p_new_code)), p_new_hash, v_order.phone, 'valid',
      v_order.buyer_name, v_order.buyer_email
    )
    returning id into v_new_ticket_id;
  end if;

  if v_listing.event_id is not null then
    select title into v_event_title from events where id = v_listing.event_id;
  end if;
  if v_listing.tier_id is not null then
    select name into v_tier_name from ticket_tiers where id = v_listing.tier_id;
  end if;

  return jsonb_build_object(
    'success', true,
    'already_paid', false,
    'order_id', v_order.id,
    'listing_id', v_listing.id,
    'new_code', case when v_new_ticket_id is not null then upper(trim(p_new_code)) else null end,
    'ticket_source', v_listing.ticket_source,
    'proof_url', v_listing.proof_url,
    'event_title', coalesce(v_event_title, v_listing.external_event_title, 'Verified Resale Pass'),
    'tier_name', coalesce(v_tier_name, v_listing.external_tier_name, 'General Pass'),
    'seller_payout_phone', v_listing.seller_payout_phone,
    'seller_email', v_listing.seller_email,
    'seller_net_kes', v_listing.seller_net_kes,
    'buyer_phone', v_order.phone,
    'buyer_email', v_order.buyer_email
  );
end;
$$;

-- 8. Upgrade transfer_ticket RPC with optional Gift metadata
create or replace function transfer_ticket(
  p_old_code text,
  p_from_phone text,
  p_to_phone text,
  p_new_code text,
  p_new_hash text,
  p_is_gift boolean default false,
  p_gifted_by_name text default null,
  p_recipient_name text default null,
  p_recipient_email text default null,
  p_gift_message text default null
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
    return jsonb_build_object('success', false, 'error', 'Only active unused tickets can be transferred or gifted.');
  end if;

  if right(regexp_replace(v_old.phone, '\D', '', 'g'), 9) <> right(regexp_replace(p_from_phone, '\D', '', 'g'), 9) then
    return jsonb_build_object('success', false, 'error', 'Current holder phone number does not match this ticket.');
  end if;

  update tickets
  set status = 'void'
  where id = v_old.id;

  insert into tickets (
    order_id, event_id, tier_id, code, hash, phone, status,
    max_scans, seat_label, is_gift, gifted_by_name, gift_message,
    attendee_name, attendee_email
  )
  values (
    v_old.order_id, v_old.event_id, v_old.tier_id,
    upper(trim(p_new_code)), p_new_hash, p_to_phone, 'valid',
    coalesce(v_old.max_scans, 1), v_old.seat_label,
    coalesce(p_is_gift, false),
    nullif(trim(coalesce(p_gifted_by_name, '')), ''),
    nullif(trim(coalesce(p_gift_message, '')), ''),
    nullif(trim(coalesce(p_recipient_name, '')), ''),
    nullif(trim(coalesce(p_recipient_email, '')), '')
  )
  returning id into v_new_id;

  insert into ticket_transfers (old_ticket_id, new_ticket_id, from_phone, to_phone)
  values (v_old.id, v_new_id, v_old.phone, p_to_phone);

  select title into v_event_title from events where id = v_old.event_id;
  select name into v_tier_name from ticket_tiers where id = v_old.tier_id;

  return jsonb_build_object(
    'success', true,
    'new_code', upper(trim(p_new_code)),
    'event_title', coalesce(v_event_title, 'TicketProm Event'),
    'tier_name', coalesce(v_tier_name, 'Pass')
  );
end;
$$;

-- 9. Update confirm_reservation to let order_type = 'resale' pass through cleanly
create or replace function confirm_reservation(
  p_checkout_request_id text,
  p_receipt_number text,
  p_paid_amount int
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_order orders%rowtype;
  v_promo promotions%rowtype;
  v_level smallint := 1;
  v_days int := 7;
  v_was_released boolean := false;
  v_has_items boolean := false;
  v_item record;
  v_tier ticket_tiers%rowtype;
begin
  select * into v_order
  from orders
  where checkout_request_id = p_checkout_request_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Order not found');
  end if;

  if v_order.status = 'paid' then
    if (v_order.mpesa_receipt is null or v_order.mpesa_receipt like 'MPQ%')
       and p_receipt_number is not null
       and p_receipt_number not like 'MPQ%'
       and p_receipt_number not like 'SIM%' then
      update orders set mpesa_receipt = p_receipt_number where id = v_order.id;
    end if;

    return jsonb_build_object(
      'success', true,
      'order_id', v_order.id,
      'order_type', v_order.order_type,
      'sponsorship_id', v_order.sponsorship_id,
      'resale_listing_id', v_order.resale_listing_id,
      'already_paid', true
    );
  end if;

  if v_order.amount_kes <> p_paid_amount then
    return jsonb_build_object('success', false, 'error', 'Amount mismatch');
  end if;

  v_was_released := v_order.status in ('expired', 'failed');

  if v_order.order_type = 'promotion' and v_order.promotion_id is not null then
    update orders
    set status = 'paid',
        mpesa_receipt = p_receipt_number
    where id = v_order.id;

    select * into v_promo from promotions where id = v_order.promotion_id for update;
    if found then
      v_level := case v_promo.package
        when 'takeover' then 3
        when 'spotlight' then 2
        else 1
      end;
      v_days := case v_promo.package
        when 'takeover' then 30
        when 'spotlight' then 14
        else 7
      end;

      update promotions
      set paid = true,
          status = 'active',
          mpesa_receipt = p_receipt_number,
          starts_at = now(),
          ends_at = now() + make_interval(days => v_days)
      where id = v_promo.id;

      update events
      set promo_level = greatest(promo_level, v_level),
          promo_until = greatest(coalesce(promo_until, now()), now() + make_interval(days => v_days))
      where id = v_promo.event_id;
    end if;

  elsif v_order.order_type = 'sponsorship' and v_order.sponsorship_id is not null then
    update orders
    set status = 'paid',
        mpesa_receipt = p_receipt_number
    where id = v_order.id;

    update sponsorship_applications
    set payment_status = 'paid',
        status = 'pending',
        mpesa_receipt = p_receipt_number,
        paid_at = now(),
        updated_at = now()
    where id = v_order.sponsorship_id;

  elsif v_order.order_type = 'resale' then
    -- Settled via confirm_resale_purchase() in callback / verify-mpesa
    return jsonb_build_object(
      'success', true,
      'order_id', v_order.id,
      'order_type', 'resale',
      'resale_listing_id', v_order.resale_listing_id,
      'event_id', v_order.event_id,
      'tier_id', v_order.tier_id,
      'quantity', v_order.quantity,
      'phone', v_order.phone,
      'already_paid', false
    );

  else
    for v_item in
      select tier_id, sum(quantity) as qty
      from order_items
      where order_id = v_order.id
      group by tier_id
      order by tier_id
    loop
      v_has_items := true;
      select * into v_tier from ticket_tiers where id = v_item.tier_id for update;
      if not found then
        return jsonb_build_object('success', false, 'error', 'Tier missing');
      end if;

      if v_was_released then
        if (v_tier.capacity - v_tier.sold - v_tier.reserved) < v_item.qty then
          update orders
          set status = 'overbooked_refund_due',
              mpesa_receipt = p_receipt_number
          where id = v_order.id;
          return jsonb_build_object('success', false, 'overbooked', true, 'order_id', v_order.id, 'error', 'Order expired and capacity sold out — refund required');
        end if;
      end if;
    end loop;

    if not v_has_items and v_order.tier_id is not null then
      select * into v_tier from ticket_tiers where id = v_order.tier_id for update;
      if found and v_was_released then
        if (v_tier.capacity - v_tier.sold - v_tier.reserved) < v_order.quantity then
          update orders
          set status = 'overbooked_refund_due',
              mpesa_receipt = p_receipt_number
          where id = v_order.id;
          return jsonb_build_object('success', false, 'overbooked', true, 'order_id', v_order.id, 'error', 'Order expired and capacity sold out — refund required');
        end if;
      end if;
    end if;

    if v_has_items then
      for v_item in
        select tier_id, sum(quantity) as qty
        from order_items
        where order_id = v_order.id
        group by tier_id
      loop
        if v_was_released then
          update ticket_tiers set sold = sold + v_item.qty where id = v_item.tier_id;
        else
          update ticket_tiers
          set reserved = greatest(0, reserved - v_item.qty),
              sold = sold + v_item.qty
          where id = v_item.tier_id;
        end if;
      end loop;
    elsif v_order.tier_id is not null then
      if v_was_released then
        update ticket_tiers set sold = sold + v_order.quantity where id = v_order.tier_id;
      else
        update ticket_tiers
        set reserved = greatest(0, reserved - v_order.quantity),
            sold = sold + v_order.quantity
        where id = v_order.tier_id;
      end if;
    end if;

    update orders
    set status = 'paid',
        mpesa_receipt = p_receipt_number
    where id = v_order.id;
  end if;

  return jsonb_build_object(
    'success', true,
    'order_id', v_order.id,
    'order_type', v_order.order_type,
    'promotion_id', v_order.promotion_id,
    'sponsorship_id', v_order.sponsorship_id,
    'resale_listing_id', v_order.resale_listing_id,
    'event_id', v_order.event_id,
    'tier_id', v_order.tier_id,
    'quantity', v_order.quantity,
    'phone', v_order.phone
  );
end;
$$;
