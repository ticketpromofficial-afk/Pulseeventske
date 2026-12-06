-- ==============================================================================
-- PULSE EVENTS KE (TICKET PROMO): Phase 1 Real Events Readiness & Demo Seed Cleanup
-- Run in Supabase SQL Editor after 016_conversion_and_growth_engine.sql
-- ==============================================================================

-- 1. Ensure public media bucket exists for real event posters & background videos
insert into storage.buckets (id, name, public)
values ('event-posters', 'event-posters', true)
on conflict (id) do update set public = true;

-- 2. Index for upcoming published events catalog queries
create index if not exists idx_events_published_upcoming
  on events(status, starts_at, ends_at)
  where status = 'published';

-- 3. Safely remove initial demo seed events ONLY if they have zero orders
delete from events
where slug in (
  'pulse-nairobi-festival-2026',
  'savanna-dev-ai-summit-2027',
  'diani-sunset-beach-rave-2027'
)
and not exists (
  select 1 from orders o where o.event_id = events.id
);
