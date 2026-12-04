-- ==============================================================================
-- TICKETPROM: KES 1,000 M-Pesa Fee Integration for Sponsorship Applications
-- Run in Supabase SQL Editor after 011_marketing_and_analytics.sql
-- ==============================================================================

-- 1. Extend Sponsorship Applications for M-Pesa Fee Tracking
alter table sponsorship_applications
  add column if not exists fee_kes integer not null default 1000 check (fee_kes >= 0),
  add column if not exists payment_status text not null default 'pending'
    check (payment_status in ('pending', 'paid', 'failed', 'waived')),
  add column if not exists checkout_request_id text unique,
  add column if not exists mpesa_receipt text,
  add column if not exists paid_at timestamptz;

alter table sponsorship_applications drop constraint if exists sponsorship_applications_status_check;
alter table sponsorship_applications
  add constraint sponsorship_applications_status_check
  check (status in ('pending_payment', 'pending', 'under_review', 'matched', 'approved', 'declined'));

create index if not exists idx_sponsorships_checkout_req
  on sponsorship_applications(checkout_request_id)
  where checkout_request_id is not null;

-- 2. Extend Orders for Sponsorship Fee Payments (event_id nullable for pre-listing pitches)
alter table orders
  alter column event_id drop not null;

alter table orders drop constraint if exists orders_order_type_check;
alter table orders
  add constraint orders_order_type_check
  check (order_type in ('ticket', 'promotion', 'sponsorship'));

alter table orders
  add column if not exists sponsorship_id uuid references sponsorship_applications(id) on delete set null;

-- 3. Update confirm_reservation to settle sponsorship fee orders atomically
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

  else
    -- Lock and verify capacity across order_items or legacy tier_id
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

    -- Apply inventory transitions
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
    'event_id', v_order.event_id,
    'tier_id', v_order.tier_id,
    'quantity', v_order.quantity,
    'phone', v_order.phone
  );
end;
$$;

-- Allow sb_secret_ service role keys to update profile roles cleanly via Supabase Admin API
create or replace function prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
as $$
begin
  if current_setting('request.jwt.claim.role', true) = 'service_role'
     or current_setting('role', true) = 'service_role'
     or current_user = 'service_role' then
    return new;
  end if;

  if not is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Forbidden: cannot modify role directly';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'Forbidden: cannot modify active status directly';
    end if;
  end if;

  return new;
end;
$$;
