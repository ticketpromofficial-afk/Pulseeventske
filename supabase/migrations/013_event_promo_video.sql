-- ==============================================================================
-- TICKETPROM: Optional Event Promotional Video URL
-- Run in Supabase SQL Editor after 012_sponsorship_payment.sql
-- ==============================================================================

alter table events
  add column if not exists promo_video_url text;
