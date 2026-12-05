-- ==============================================================================
-- TICKETPROM: Optional Event Custom Background Video URL
-- Run in Supabase SQL Editor after 014_cms_copy_refresh.sql
-- ==============================================================================

alter table events
  add column if not exists background_video_url text;
