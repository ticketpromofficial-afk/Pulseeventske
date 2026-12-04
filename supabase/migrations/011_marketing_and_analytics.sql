-- ==============================================================================
-- PULSE EVENTS KE (TICKET PROMO): Phase 6 Marketing, Promo Controls & Analytics KPIs
-- Run in Supabase SQL Editor after 010_notifications_and_staff.sql
-- ==============================================================================

-- 1. Extend promo_codes with minimum quantity & reserved counter
alter table promo_codes
  add column if not exists min_quantity integer not null default 1 check (min_quantity >= 1),
  add column if not exists reserved_count integer not null default 0 check (reserved_count >= 0);

-- 2. Platform KPI Summary Function for O(1) Admin Overview
create or replace function get_platform_kpis()
returns jsonb
language sql
stable
security definer
as $$
  select jsonb_build_object(
    'ticketRevenueKes', coalesce((select sum(amount_kes) from orders where status = 'paid' and order_type <> 'promotion'), 0),
    'promoRevenueKes', coalesce((select sum(amount_kes) from orders where status = 'paid' and order_type = 'promotion'), 0),
    'pendingOrdersCount', (select count(*) from orders where status = 'pending'),
    'expiredOrdersCount', (select count(*) from orders where status = 'expired'),
    'recoverySentCount', (select count(*) from orders where recovery_sent_at is not null),
    'totalTicketsIssued', (select count(*) from tickets),
    'checkedInCount', (select count(*) from tickets where status = 'used'),
    'validCount', (select count(*) from tickets where status = 'valid'),
    'publishedEventsCount', (select count(*) from events where status = 'published'),
    'pendingReviewsCount', (select count(*) from events where status = 'pending_review'),
    'failedNotificationsCount', (select count(*) from notification_logs where status = 'failed')
  );
$$;
