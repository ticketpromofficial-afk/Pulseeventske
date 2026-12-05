-- ==============================================================================
-- TICKETPROM: Refresh hero & footer CMS copy in site_settings
-- Run in Supabase SQL Editor after 013_event_promo_video.sql
-- ==============================================================================

update site_settings
set
  value = jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(
          value,
          '{headlinePrefix}',
          '"Your "'::jsonb
        ),
        '{headlineHighlight}',
        '"unforgettable experiences"'::jsonb
      ),
      '{headlineSuffix}',
      '" starts here."'::jsonb
    ),
    '{subtitle}',
    '"Skip the queues. Discover standout concerts, cultural festivals, comedy shows, and industry gatherings across Kenya. Reserve your place in seconds and walk straight in from your phone."'::jsonb
  ),
  updated_at = now()
where key = 'hero';

update site_settings
set
  value = jsonb_set(
    value,
    '{copyright}',
    '"© 2026 TicketProm. All rights reserved."'::jsonb
  ),
  updated_at = now()
where key = 'footer';
