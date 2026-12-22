-- Route imported listings through TicketProm checkout and add a starter tier
-- wherever the event does not already have organizer-configured tiers.
with configured_tiers (
  slug, name, price_kes, capacity, tier_type, tickets_per_unit
) as (
  values
    ('the-bag-christmas-special-2026', 'Single Pass', 4500, 300, 'general', 1),
    ('the-bag-christmas-special-2026', 'VIP Table of 6', 50000, 20, 'group', 6),
    ('mara-sugar-vs-muranga-seals-2026', 'Regular', 200, 1000, 'general', 1),
    ('mara-sugar-vs-muranga-seals-2026', 'VIP', 500, 100, 'vip', 1),
    ('nairobi-social-and-political-walk-2026-12-21', 'General Admission', 1000, 100, 'general', 1),
    ('family-flani-experience-cocktail-party-2026', 'Advance', 1500, 250, 'general', 1),
    ('100-cities-project-nairobi-dinner-2026-12-25', 'Meetup Registration', 1500, 6, 'general', 1),
    ('zawadi-band-the-grove-2026-12-25', 'General Admission', 1000, 100, 'general', 1),
    ('mahanahim-encounter-season-1-2026-12-26', 'Free Registration', 0, 300, 'general', 1),
    ('sound-afrique-kilifi-2026', 'General Admission', 2500, 300, 'general', 1),
    ('unity-in-diversity-nairobi-2026', 'General Admission', 1000, 300, 'general', 1),
    ('dear-someone-book-launch-2026', 'Free Registration', 0, 50, 'general', 1),
    ('amboseli-crossover-2026', 'Resident (per person sharing)', 39500, 40, 'general', 1),
    ('afreqa-music-festival-2026', 'General Admission', 2500, 500, 'general', 1),
    ('beirut-after-dark-2026', 'Advance', 2000, 250, 'general', 1),
    ('is-it-love-or-lust-nairobi-2026', 'Regular', 2500, 200, 'general', 1),
    ('is-it-love-or-lust-nairobi-2026', 'VIP', 5000, 50, 'vip', 1),
    ('ballpoint-karaoke-night-december-2026', 'Advance (Redeemable on Food & Drink)', 500, 100, 'general', 1),
    ('sip-and-social-festive-2026', 'Advance Single', 3500, 200, 'general', 1),
    ('sip-and-social-festive-2026', 'Tickets For 2', 6000, 100, 'group', 2),
    ('ozone-k-pop-in-motion-2026', 'Advance', 1500, 200, 'early_bird', 1),
    ('ozone-k-pop-in-motion-2026', 'Gate', 2000, 200, 'general', 1),
    ('corporate-game-night-nairobi-2027', 'Advance', 2000, 200, 'general', 1),
    ('corporate-game-night-nairobi-2027', 'Gate', 2500, 200, 'general', 1),
    ('nairobi-fashion-week-2027', 'Early Bird Regular', 3000, 300, 'general', 1),
    ('nairobi-fashion-week-2027', 'Early Bird VIP', 5500, 100, 'vip', 1),
    ('nairobi-fashion-week-2027', 'Early Bird VVIP', 10000, 50, 'vip', 1),
    ('nairobi-fashion-week-2027', 'Early Bird Regular Group of 3', 8500, 30, 'group', 3),
    ('nairobi-fashion-week-2027', 'Early Bird VIP Group of 2', 10000, 20, 'group', 2),
    ('nairobi-fashion-week-2027', 'Early Bird VVIP Group of 2', 19000, 10, 'group', 2),
    ('the-showstoppers-indian-idol-16-2027', 'Silver Tickets - Early Bird', 3500, 300, 'early_bird', 1),
    ('the-showstoppers-indian-idol-16-2027', 'Advance - Silver Ticket', 5000, 300, 'general', 1),
    ('nairobi-international-college-fair-2027', 'Free Registration', 0, 1000, 'general', 1),
    ('biea-graduate-conference-2027', 'Free Registration', 0, 250, 'general', 1),
    ('study-abroad-university-fair-january-2027', 'Free Registration', 0, 500, 'general', 1),
    ('biea-research-policy-series-2027', 'Free Registration', 0, 200, 'general', 1)
)
insert into ticket_tiers (
  event_id, name, price_kes, capacity, sold, reserved, tier_type,
  tickets_per_unit, max_scans, perks
)
select
  e.id, t.name, t.price_kes, t.capacity, 0, 0, t.tier_type,
  t.tickets_per_unit, 1, '{}'::text[]
from configured_tiers t
join events e on e.slug = t.slug
where not exists (
  select 1 from ticket_tiers existing where existing.event_id = e.id
);

-- Keep unrecognized imported events purchasable too; organizers can replace
-- this starter tier with their exact price and inventory in the dashboard.
insert into ticket_tiers (
  event_id, name, price_kes, capacity, sold, reserved, tier_type,
  tickets_per_unit, max_scans, perks
)
select e.id, 'General Admission', 1000, 100, 0, 0, 'general', 1, 1, '{}'::text[]
from events e
where coalesce(e.event_config, '{}'::jsonb) ? 'externalRegistrationUrl'
  and not exists (
    select 1 from ticket_tiers existing where existing.event_id = e.id
  );

update events
set
  event_config = coalesce(event_config, '{}'::jsonb) - 'externalRegistrationUrl',
  description = regexp_replace(
    description,
    '\s*(Registration and details|Registration is hosted by the organizer|In-person and online registration|Details and registration|Event details and registration|Registration):?\s*https?://[^\s]+',
    '',
    'gi'
  ),
  updated_at = now()
where coalesce(event_config, '{}'::jsonb) ? 'externalRegistrationUrl'
   or description ~* 'https?://(www\.)?(ticketsasa|eventbrite|tikiti|kunafom)\.';
