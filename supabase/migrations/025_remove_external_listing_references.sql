update events
set
  description = case slug
    when 'is-it-love-or-lust-nairobi-2026' then 'An evening event at Urbanwoods Hotel Suites by ICON in Kilimani, Nairobi.'
    when 'ballpoint-karaoke-night-december-2026' then 'Karaoke night at Ballpoint Social Club in Nairobi.'
    when 'sip-and-social-festive-2026' then 'A festive afternoon of wine and socializing at Graze & Grape Wines, Waiyaki Way.'
    when 'ozone-k-pop-in-motion-2026' then 'A K-pop event at Ozone Trampoline Park on Limuru Road, Nairobi.'
    when 'afreqa-music-festival-2026' then 'A New Year''s Eve EDM festival at the Kenya Railway Museum.'
    when 'corporate-game-night-nairobi-2027' then 'Corporate Game Night at Village Market, Nairobi.'
    when 'nairobi-fashion-week-2027' then 'Nairobi Fashion Week at Sarit Centre.'
    when 'the-showstoppers-indian-idol-16-2027' then 'A live show at The Sarit Centre Expo.'
    when 'nairobi-international-college-fair-2027' then 'A free college fair at Villa Rosa Kempinski.'
    when 'biea-graduate-conference-2027' then 'African Agencies: Entangled Pasts, Changing Worlds, Shared Futures, hosted by the British Institute in Eastern Africa.'
    when 'study-abroad-university-fair-january-2027' then 'Meet representatives from international universities at Villa Rosa Kempinski.'
    when 'biea-research-policy-series-2027' then 'Dr. Jorg Wiegratz discusses the sports boom in East Africa at the British Institute in Eastern Africa.'
    else trim(regexp_replace(
      regexp_replace(description, 'https?://[^[:space:]]+', '', 'gi'),
      '(listed by (Ticketsasa|Eventbrite|Tikiti|KUNAFOM)|registration and details|registration is hosted by the organizer|in-person and online registration|details and registration|event details and registration):?',
      '',
      'gi'
    ))
  end,
  event_config = coalesce(event_config, '{}'::jsonb) - 'externalRegistrationUrl',
  updated_at = now()
where coalesce(event_config, '{}'::jsonb) ? 'externalRegistrationUrl'
   or description ~* '(ticketsasa|eventbrite|tikiti|kunafom|https?://)';
