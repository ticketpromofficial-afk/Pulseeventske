with upcoming_events (
  slug, title, category, description, venue, county, starts_at, ends_at, theme_hue
) as (
  values
    ('2026-new-years-eve-party-tigoni', '2026 New Year''s Eve Party', 'Parties',
     'Welcome 2027 with an in-person New Year''s Eve celebration at Agikuyu Cultural Paradise in Tigoni. Ticket price is estimated because the organizer did not publish one.',
     'Agikuyu Cultural Paradise, Tigoni', 'Kiambu', timestamptz '2026-12-31T16:00:00+03:00', timestamptz '2027-01-01T05:00:00+03:00', 0.92),
    ('aromatherapy-class-nairobi-2027-01-10', 'Aromatherapy Class - January Session', 'Health',
     'Learn to use essential oils and make massage oil, bath salts and body scrub at The Biblica Conference Centre. Ticket price is estimated because the organizer did not publish one.',
     'The Biblica Conference Centre, Denis Pritt Road', 'Nairobi', timestamptz '2027-01-10T14:00:00+03:00', null::timestamptz, 0.62),
    ('lmi-leadership-celebration-2027', 'LMI Leadership Celebration', 'Business',
     'An afternoon of leadership stories, networking and celebration with LMI East Africa at Muthaiga Country Club. Organizer-listed registration price: KSh 2,000.',
     'Muthaiga Country Club, 30 Muthaiga Road', 'Nairobi', timestamptz '2027-01-19T16:00:00+03:00', timestamptz '2027-01-19T18:00:00+03:00', 0.35),
    ('godless-corner-nairobi-2027-01-10', 'The Godless Corner - January Meetup', 'Community',
     'A monthly discussion and networking meetup for Nairobi''s non-religious community at Swiss-Belinn Nairobi. Ticket price is estimated because the organizer did not publish one.',
     'Swiss-Belinn Nairobi, Kileleshwa', 'Nairobi', timestamptz '2027-01-10T16:00:00+03:00', null::timestamptz, 0.62),
    ('odoo-academy-payroll-hr-nairobi-2027', 'Odoo Academy: Payroll & HR Training', 'Technology',
     'A free, full-day hands-on session covering employee management, contracts, attendance, payroll and reporting at Standard Chartered Bank''s Nairobi head office.',
     'Standard Chartered Bank Head Office, 48 Westlands Road', 'Nairobi', timestamptz '2027-01-27T09:00:00+03:00', timestamptz '2027-01-27T17:00:00+03:00', 0.35),
    ('tour-embu-falls-2027-01-31', 'Tour to Embu Falls', 'Travel',
     'A three-hour guided outing to Embu Falls, meeting at Java Blue in Embu. Ticket price is estimated because the organizer did not publish one.',
     'Java Blue, Embu', 'Embu', timestamptz '2027-01-31T10:00:00+03:00', timestamptz '2027-01-31T13:00:00+03:00', 0.45),
    ('innovation-technology-bootcamp-nakuru-2027', 'Innovation & Technology Bootcamp 2027 | Nakuru', 'Technology',
     'Two days of hands-on IoT, phone repair, problem-solving and tech entrepreneurship, hosted by Africa Tech Space and Rift Valley Institute of Business Studies. Organizer-listed participation fee: KSh 1,500.',
     'Biashara Centre, 4th Floor, Nakuru', 'Nakuru', timestamptz '2027-01-21T08:00:00+03:00', timestamptz '2027-01-22T17:00:00+03:00', 0.35),
    ('odoo-academy-crm-sales-nairobi-2027', 'Odoo Academy: CRM & Sales Training', 'Technology',
     'A free, full-day Nairobi training on managing sales prospects and CRM workflows with Odoo at Standard Chartered Bank''s head office.',
     'Standard Chartered Bank Head Office, 48 Westlands Road', 'Nairobi', timestamptz '2027-02-03T08:30:00+03:00', timestamptz '2027-02-03T17:00:00+03:00', 0.35),
    ('nairobi-tech-week-lab-zero-2027', 'Nairobi Tech Week (Lab Zero)', 'Technology',
     'Five hands-on days of robotics and AI for students at Nova Pioneer International School, ending with a student demo day. The organizer lists USD 500 for the full week and USD 75 for Demo Day; KES ticket prices are approximate conversions.',
     'Nova Pioneer International School, Nairobi', 'Nairobi', timestamptz '2027-02-22T09:00:00+03:00', timestamptz '2027-02-26T17:00:00+03:00', 0.35),
    ('east-africa-business-growth-ai-summit-2027', 'East Africa Business Growth, AI & Digital Transformation Summit 2027', 'Business',
     'A Nairobi summit for entrepreneurs, business leaders and technology professionals on regional growth and practical AI and digital-transformation strategies. Ticket price is estimated because the organizer did not publish one.',
     'Westlands, Nairobi', 'Nairobi', timestamptz '2027-03-18T09:00:00+03:00', timestamptz '2027-03-18T11:00:00+03:00', 0.35),
    ('she-power-conference-nairobi-2027', 'She Power Conference 2027', 'Business',
     'A Nairobi conference with opportunities to learn, network and pitch a business. The venue is to be confirmed by the organizer; TicketProm price is estimated.',
     'Nairobi (venue to be confirmed)', 'Nairobi', timestamptz '2027-03-20T08:00:00+03:00', timestamptz '2027-03-20T17:00:00+03:00', 0.92),
    ('afte-kenya-finance-trading-expo-2027', 'Africa Finance & Trading Expo - AFTE Kenya 2027', 'Business',
     'The two-day AFTE expo brings together Africa''s Forex, crypto and fintech ecosystem at Sarit Expo Centre. Ticket price is estimated because the organizer did not publish one.',
     'The Sarit Expo Centre, Karuna Road', 'Nairobi', timestamptz '2027-03-23T10:30:00+03:00', timestamptz '2027-03-24T18:00:00+03:00', 0.35),
    ('worldview-education-fair-nairobi-2027', 'Worldview Education Fair 2027 - Nairobi', 'Education',
     'Meet international university representatives, explore study-abroad options and learn about scholarship opportunities at Nairobi Serena Hotel. Ticket price is estimated because the organizer did not publish one.',
     'Nairobi Serena Hotel, Kenyatta Avenue', 'Nairobi', timestamptz '2027-03-20T12:00:00+03:00', timestamptz '2027-03-20T17:00:00+03:00', 0.35),
    ('kpra-business-home-expo-2027', 'KPRA Business & Home Expo 2027', 'Business',
     'A three-day property, business and home-solutions expo by the Kenya Professional Realtors Association at Garden City Mall. Ticket price is estimated because the organizer did not publish one.',
     'Garden City Mall, Thika Road', 'Nairobi', timestamptz '2027-03-19T09:00:00+03:00', timestamptz '2027-03-21T18:00:00+03:00', 0.35),
    ('godless-corner-nairobi-2027-02-14', 'The Godless Corner - February Meetup', 'Community',
     'The February edition of the monthly discussion and networking meetup for Nairobi''s non-religious community at Swiss-Belinn Nairobi. Ticket price is estimated because the organizer did not publish one.',
     'Swiss-Belinn Nairobi, Kileleshwa', 'Nairobi', timestamptz '2027-02-14T16:00:00+03:00', null::timestamptz, 0.62),
    ('godless-corner-nairobi-2027-03-14', 'The Godless Corner - March Meetup', 'Community',
     'The March edition of the monthly discussion and networking meetup for Nairobi''s non-religious community at Swiss-Belinn Nairobi. Ticket price is estimated because the organizer did not publish one.',
     'Swiss-Belinn Nairobi, Kileleshwa', 'Nairobi', timestamptz '2027-03-14T16:00:00+03:00', null::timestamptz, 0.62),
    ('aromatherapy-class-nairobi-2027-02-14', 'Aromatherapy Class - February Session', 'Health',
     'Learn to use essential oils and make massage oil, bath salts and body scrub at The Biblica Conference Centre. Ticket price is estimated because the organizer did not publish one.',
     'The Biblica Conference Centre, Denis Pritt Road', 'Nairobi', timestamptz '2027-02-14T14:00:00+03:00', null::timestamptz, 0.62),
    ('aromatherapy-class-nairobi-2027-03-14', 'Aromatherapy Class - March Session', 'Health',
     'Learn to use essential oils and make massage oil, bath salts and body scrub at The Biblica Conference Centre. Ticket price is estimated because the organizer did not publish one.',
     'The Biblica Conference Centre, Denis Pritt Road', 'Nairobi', timestamptz '2027-03-14T14:00:00+03:00', null::timestamptz, 0.62),
    ('zawadi-band-the-grove-2027-01-01', 'Zawadi Band at The Grove - January Session', 'Music',
     'A saxophonist session by Zawadi Band at The Grove Restaurant on Riverside Drive. Ticket price is estimated because the organizer did not publish one.',
     'The Grove Restaurant, Riverside Drive', 'Nairobi', timestamptz '2027-01-01T18:00:00+03:00', null::timestamptz, 0.12),
    ('mahanahim-encounter-season-1-2027-01-02', 'Mahanahim Encounter Season 1 - January Session', 'Community',
     'A church gathering at River Of Life Christian Fellowship in Thika. Free registration.',
     'River Of Life Christian Fellowship, Makongeni Phase 10', 'Kiambu', timestamptz '2027-01-02T13:00:00+03:00', null::timestamptz, 0)
)
insert into events (
  slug, title, category, description, venue, county, starts_at, ends_at,
  theme_hue, status, promo_level, featured_override, event_format, fee_mode,
  organizer_verified, event_config
)
select
  slug, title, category, description, venue, county, starts_at, ends_at,
  theme_hue, 'published', 0, false, 'in_person', 'pass_to_buyer', false, '{}'::jsonb
from upcoming_events
on conflict (slug) do update set
  title = excluded.title,
  category = excluded.category,
  description = excluded.description,
  venue = excluded.venue,
  county = excluded.county,
  starts_at = excluded.starts_at,
  ends_at = excluded.ends_at,
  theme_hue = excluded.theme_hue,
  status = excluded.status,
  event_config = coalesce(events.event_config, '{}'::jsonb) - 'externalRegistrationUrl',
  updated_at = now();

with upcoming_tiers (
  slug, name, price_kes, capacity, tier_type, tickets_per_unit
) as (
  values
    ('2026-new-years-eve-party-tigoni', 'General Admission (estimated)', 2500, 300, 'general', 1),
    ('aromatherapy-class-nairobi-2027-01-10', 'Workshop Pass (estimated)', 2500, 40, 'general', 1),
    ('lmi-leadership-celebration-2027', 'Registration', 2000, 150, 'general', 1),
    ('godless-corner-nairobi-2027-01-10', 'Community Meetup (estimated)', 500, 100, 'general', 1),
    ('odoo-academy-payroll-hr-nairobi-2027', 'Free Registration', 0, 100, 'general', 1),
    ('tour-embu-falls-2027-01-31', 'Tour Pass (estimated)', 1500, 50, 'general', 1),
    ('innovation-technology-bootcamp-nakuru-2027', 'Bootcamp Pass', 1500, 100, 'multi_day', 1),
    ('odoo-academy-crm-sales-nairobi-2027', 'Free Registration', 0, 100, 'general', 1),
    ('nairobi-tech-week-lab-zero-2027', 'Full Week (USD 500 equivalent)', 65000, 100, 'multi_day', 1),
    ('nairobi-tech-week-lab-zero-2027', 'Demo Day Only (USD 75 equivalent)', 9750, 100, 'general', 1),
    ('east-africa-business-growth-ai-summit-2027', 'Summit Pass (estimated)', 1500, 200, 'general', 1),
    ('she-power-conference-nairobi-2027', 'Conference Pass (estimated)', 2500, 300, 'general', 1),
    ('afte-kenya-finance-trading-expo-2027', 'Expo Pass (estimated)', 2500, 500, 'general', 1),
    ('worldview-education-fair-nairobi-2027', 'Fair Pass (estimated)', 500, 300, 'general', 1),
    ('kpra-business-home-expo-2027', 'Expo Pass (estimated)', 500, 500, 'general', 1),
    ('godless-corner-nairobi-2027-02-14', 'Community Meetup (estimated)', 500, 100, 'general', 1),
    ('godless-corner-nairobi-2027-03-14', 'Community Meetup (estimated)', 500, 100, 'general', 1),
    ('aromatherapy-class-nairobi-2027-02-14', 'Workshop Pass (estimated)', 2500, 40, 'general', 1),
    ('aromatherapy-class-nairobi-2027-03-14', 'Workshop Pass (estimated)', 2500, 40, 'general', 1),
    ('zawadi-band-the-grove-2027-01-01', 'General Admission (estimated)', 1000, 100, 'general', 1),
    ('mahanahim-encounter-season-1-2027-01-02', 'Free Registration', 0, 300, 'general', 1)
)
insert into ticket_tiers (
  event_id, name, price_kes, capacity, sold, reserved, tier_type,
  tickets_per_unit, max_scans, perks
)
select
  e.id, t.name, t.price_kes, t.capacity, 0, 0, t.tier_type,
  t.tickets_per_unit, 1, '{}'::text[]
from upcoming_tiers t
join events e on e.slug = t.slug
where not exists (
  select 1 from ticket_tiers existing where existing.event_id = e.id
);
