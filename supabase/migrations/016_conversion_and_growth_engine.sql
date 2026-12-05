-- ==============================================================================
-- PULSE EVENTS KE (TICKET PROMO): Conversion Psychology, Fee Modes & Growth Engine
-- Run in Supabase SQL Editor after 015_event_background_video.sql
-- ==============================================================================

-- 1. Events: Fee Absorption Mode & Verified Organizer Trust Signals
alter table events
  add column if not exists fee_mode text not null default 'pass_to_buyer'
    check (fee_mode in ('pass_to_buyer', 'absorb')),
  add column if not exists organizer_verified boolean not null default false;

-- 2. Ticket Tiers: Price Anchoring (Compare-At Price) & Conversion Badges
alter table ticket_tiers
  add column if not exists compare_at_price_kes integer check (compare_at_price_kes is null or compare_at_price_kes >= 0),
  add column if not exists badge_text text;

-- 3. Waitlist: Notification Tracking to Prevent Duplicate Alerts
alter table event_waitlist
  add column if not exists notified_at timestamptz,
  add column if not exists notified_count integer not null default 0 check (notified_count >= 0);

create index if not exists idx_waitlist_pending_notify
  on event_waitlist(event_id, tier_id, created_at)
  where notified_at is null;

-- 4. Organizer Checkout Funnel Summary RPC (Conversion & Abandoned Revenue Telemetry)
create or replace function get_organizer_funnel_stats(p_event_ids uuid[])
returns jsonb
language sql
stable
security definer
as $$
  select jsonb_build_object(
    'paidOrders', coalesce((select count(*) from orders where event_id = any(p_event_ids) and order_type = 'ticket' and status = 'paid'), 0),
    'pendingOrders', coalesce((select count(*) from orders where event_id = any(p_event_ids) and order_type = 'ticket' and status = 'pending'), 0),
    'expiredOrders', coalesce((select count(*) from orders where event_id = any(p_event_ids) and order_type = 'ticket' and status = 'expired'), 0),
    'failedOrders', coalesce((select count(*) from orders where event_id = any(p_event_ids) and order_type = 'ticket' and status = 'failed'), 0),
    'abandonedKes', coalesce((select sum(amount_kes) from orders where event_id = any(p_event_ids) and order_type = 'ticket' and status in ('expired', 'failed')), 0),
    'recoveryNudgesSent', coalesce((select count(*) from orders where event_id = any(p_event_ids) and order_type = 'ticket' and recovery_sent_at is not null), 0),
    'waitlistLeads', coalesce((select count(*) from event_waitlist where event_id = any(p_event_ids)), 0),
    'waitlistNotified', coalesce((select count(*) from event_waitlist where event_id = any(p_event_ids) and notified_at is not null), 0)
  );
$$;
