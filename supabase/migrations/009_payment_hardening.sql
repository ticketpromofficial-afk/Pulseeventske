-- ==============================================================================
-- PULSE EVENTS KE (TICKET PROMO): Phase 3 Payment Idempotency, Late-Callback Safety & Refunds
-- Run in Supabase SQL Editor after 008_universal_ticket_engine.sql
-- ==============================================================================

-- 1. Extend order_status enum with overbooked_refund_due for late-callback edge cases
do $$ begin
  alter type order_status add value if not exists 'overbooked_refund_due';
exception
  when duplicate_object then null;
end $$;

-- 2. Extend Orders with Idempotency Key, Recovery & Refund Metadata
alter table orders
  add column if not exists idempotency_key text unique,
  add column if not exists recovery_sent_at timestamptz,
  add column if not exists recovered_at timestamptz,
  add column if not exists refunded_at timestamptz,
  add column if not exists refund_reason text,
  add column if not exists refund_reference text,
  add column if not exists refunded_by uuid references profiles(id) on delete set null;

create index if not exists idx_orders_idempotency on orders(idempotency_key) where idempotency_key is not null;
create index if not exists idx_orders_recovery on orders(status, recovery_sent_at, expires_at);

-- 3. Hardened confirm_reservation supporting:
--    - multi-tier order_items + legacy tier_id
--    - real M-Pesa receipt backfill over temporary MPQ STK-query receipt
--    - safe late-callback handling after order expiry without CHECK violation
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
    'event_id', v_order.event_id,
    'tier_id', v_order.tier_id,
    'quantity', v_order.quantity,
    'phone', v_order.phone
  );
end;
$$;

-- 4. Atomic Refund Stored Procedure (voids tickets & restores inventory when requested)
create or replace function refund_order(
  p_order_id uuid,
  p_reason text default null,
  p_reference text default null,
  p_actor uuid default null,
  p_restore_inventory boolean default true
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_order orders%rowtype;
  v_item record;
  v_has_items boolean := false;
begin
  select * into v_order
  from orders
  where id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Order not found');
  end if;

  if v_order.status = 'refunded' then
    return jsonb_build_object('success', true, 'already_refunded', true);
  end if;

  if p_restore_inventory and v_order.order_type = 'ticket' and v_order.status = 'paid' then
    for v_item in
      select tier_id, sum(quantity) as qty
      from order_items
      where order_id = v_order.id
      group by tier_id
    loop
      v_has_items := true;
      update ticket_tiers
      set sold = greatest(0, sold - v_item.qty)
      where id = v_item.tier_id;
    end loop;

    if not v_has_items and v_order.tier_id is not null then
      update ticket_tiers
      set sold = greatest(0, sold - v_order.quantity)
      where id = v_order.tier_id;
    end if;
  end if;

  update orders
  set status = 'refunded',
      refunded_at = now(),
      refund_reason = nullif(trim(coalesce(p_reason, '')), ''),
      refund_reference = nullif(trim(coalesce(p_reference, '')), ''),
      refunded_by = p_actor
  where id = v_order.id;

  update tickets
  set status = 'void'
  where order_id = v_order.id and status <> 'void';

  return jsonb_build_object('success', true, 'order_id', v_order.id, 'status', 'refunded');
end;
$$;
