export interface KenyaSeedTier {
  name: string;
  price_kes: number;
  compare_at_price_kes: number | null;
  badge_text: string | null;
  capacity: number;
  tier_type:
    | "general"
    | "vip"
    | "early_bird"
    | "group"
    | "reserved_seat"
    | "multi_day"
    | "transport"
    | "online";
  tickets_per_unit?: number;
  max_scans?: number;
  group_discount_min_qty?: number | null;
  group_discount_pct?: number;
  perks: string[];
}

export interface KenyaSeedEvent {
  id: string;
  slug: string;
  title: string;
  category: string;
  description: string;
  venue: string;
  county: string;
  starts_at: string;
  ends_at: string | null;
  poster_url: string;
  theme_hue: number;
  promo_level: 0 | 1 | 2 | 3;
  featured_override: boolean;
  event_format: "in_person" | "online" | "hybrid";
  fee_mode: "pass_to_buyer" | "absorb";
  organizer_verified: boolean;
  gate_instructions: string;
  highlights: string[];
  faqs: Array<{ question: string; answer: string }>;
  tiers: KenyaSeedTier[];
  external_registration_url: string;
}

export const LEGACY_DEMO_SLUGS = [
  "pulse-nairobi-festival-2026",
  "savanna-dev-ai-summit-2027",
  "diani-sunset-beach-rave-2027",
  "nyashinski-live-carnivore-2026",
  "bien-friends-acoustic-nairobi",
  "blankets-and-wine-nairobi-dec",
  "nairobi-tech-ai-summit-2027",
  "east-africa-fintech-mpesa-summit",
  "diani-beach-afro-house-weekender",
  "mombasa-new-year-waterfront-party",
  "gondwana-ke-rooftop-sunset-westlands",
  "churchill-live-boxing-day-special",
  "nairobi-underground-standup-knt",
  "naivasha-lakeside-campout-grill",
  "eldoret-rift-half-marathon-2027",
  "kisumu-dala-lakeside-jazz-fest",
  "nanyuki-highland-trail-run-sundowner",
  "koroga-kilimani-rhythm-arboretum",
  "nairobi-coffee-craft-expo-gigiri",
  "muze-club-nairobi-electronic-2026",
  "masshouse-amapiano-saturdays-nairobi",
  "alchemist-courtyard-sundowner-westlands",
  "karura-forest-dawn-trail-yoga",
  "nyali-sunset-reggae-dub-mombasa",
  "karen-wine-cheese-jazz-tasting",
  "nairobi-founders-creators-bootcamp",
  "kenyan-saas-monetization-online-workshop",
  "mombasa-old-town-swahili-dinner",
  "nakuru-flamingo-cyclothon-bbq",
  "limuru-tea-farm-acoustic-picnic",
  "two-rivers-rnb-symphony-nairobi",
  "nairobi-night-market-street-food-parklands",
];

const externalEvent = (
  event: Omit<KenyaSeedEvent, "poster_url" | "promo_level" | "featured_override" | "event_format" | "fee_mode" | "organizer_verified" | "gate_instructions" | "highlights" | "faqs" | "tiers">
): KenyaSeedEvent => ({
  ...event,
  poster_url: "",
  promo_level: 0,
  featured_override: false,
  event_format: "in_person",
  fee_mode: "pass_to_buyer",
  organizer_verified: false,
  gate_instructions: "",
  highlights: [],
  faqs: [],
  tiers: [],
});

export const VERIFIED_KENYA_EVENTS: KenyaSeedEvent[] = [
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000001",
    slug: "the-bag-christmas-special-2026",
    title: "The BAG Christmas Special",
    category: "Parties",
    description: "The BAG Christmas Special at VetLab Sports Club in Loresho, Nairobi.",
    venue: "VetLab Sports Club, Loresho Ridge",
    county: "Nairobi",
    starts_at: "2026-12-20T14:00:00+03:00",
    ends_at: null,
    theme_hue: 0.92,
    external_registration_url:
      "https://events.kunafom.com/events/e1b6b4b6-37fb-42b6-af56-89ed49686886",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000002",
    slug: "mara-sugar-vs-muranga-seals-2026",
    title: "Mara Sugar FC vs Murang'a Seals",
    category: "Sports",
    description: "A Kenyan Premier League fixture at William Ole Ntimama Stadium.",
    venue: "William Ole Ntimama Stadium, Narok",
    county: "Narok",
    starts_at: "2026-12-21T15:00:00+03:00",
    ends_at: "2026-12-21T17:00:00+03:00",
    theme_hue: 0.35,
    external_registration_url:
      "https://www.ticketsasa.com/events/mara-sugar-fc-vs-muranga-seals",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000003",
    slug: "nairobi-social-and-political-walk-2026-12-21",
    title: "Nairobi Social and Political Walk",
    category: "Food and culture",
    description: "A guided storytelling walk about Nairobi's social and political history.",
    venue: "City Square Post Office, Nairobi",
    county: "Nairobi",
    starts_at: "2026-12-21T14:00:00+03:00",
    ends_at: null,
    theme_hue: 0.33,
    external_registration_url:
      "https://www.eventbrite.com/e/nairobi-social-and-political-walk-tickets-1278034077329",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000004",
    slug: "family-flani-experience-cocktail-party-2026",
    title: "Family Flani Experience: Cocktail Party",
    category: "Parties",
    description: "A cocktail party listed at Homeboyz HitLabzz in Nairobi.",
    venue: "Homeboyz HitLabzz, Nairobi",
    county: "Nairobi",
    starts_at: "2026-12-23T17:00:00+03:00",
    ends_at: null,
    theme_hue: 0.92,
    external_registration_url: "https://tikiti.co.ke/e/family-flani-experience",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000005",
    slug: "100-cities-project-nairobi-dinner-2026-12-25",
    title: "100 Cities Project: Nairobi Dinner with New Friends",
    category: "Food and culture",
    description: "A community dinner listed in Nairobi at the organizer's restaurant of the week.",
    venue: "Restaurant of the Week, Nairobi",
    county: "Nairobi",
    starts_at: "2026-12-25T19:00:00+03:00",
    ends_at: null,
    theme_hue: 0.33,
    external_registration_url:
      "https://www.eventbrite.com/e/100-cities-project-nairobi-dinner-with-new-friends-tickets-1839313820149",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000006",
    slug: "zawadi-band-the-grove-2026-12-25",
    title: "Zawadi Band Live at The Grove",
    category: "Music",
    description: "A saxophonist session by Zawadi Band at The Grove Restaurant.",
    venue: "The Grove Restaurant, Riverside Drive, Nairobi",
    county: "Nairobi",
    starts_at: "2026-12-25T18:00:00+03:00",
    ends_at: null,
    theme_hue: 0.12,
    external_registration_url:
      "https://www.eventbrite.com/e/zawadi-band-live-at-the-grove-saxophonist-session-tickets-2004807673720",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000007",
    slug: "mahanahim-encounter-season-1-2026-12-26",
    title: "Mahanahim Encounter Season 1",
    category: "Other",
    description: "A church gathering listed at River Of Life Christian Fellowship in Thika.",
    venue: "River Of Life Christian Fellowship, Makongeni Phase 10, Thika",
    county: "Kiambu",
    starts_at: "2026-12-26T13:00:00+03:00",
    ends_at: null,
    theme_hue: 0,
    external_registration_url:
      "https://www.eventbrite.com/e/mahanahim-encounter-season-1-tickets-2003862122551",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000008",
    slug: "sound-afrique-kilifi-2026",
    title: "S O U N D A F R I Q U E",
    category: "Music",
    description: "A music event listed at The Tribe Bandas in Kilifi.",
    venue: "The Tribe Bandas, Kilifi",
    county: "Kilifi",
    starts_at: "2026-12-26T18:00:00+03:00",
    ends_at: null,
    theme_hue: 0.12,
    external_registration_url:
      "https://www.eventbrite.com/e/s-o-u-n-d-a-f-r-i-q-u-e-tickets-2002873767354",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000009",
    slug: "unity-in-diversity-nairobi-2026",
    title: "Unity in Diversity: Nairobi Pride of Belonging",
    category: "Festival",
    description: "A community celebration in Nairobi; the organizer lists the venue as to be announced.",
    venue: "Nairobi (exact venue to be announced)",
    county: "Nairobi",
    starts_at: "2026-12-26T10:00:00+03:00",
    ends_at: "2026-12-28T12:00:00+03:00",
    theme_hue: 0.05,
    external_registration_url:
      "https://www.eventbrite.com/e/unity-in-diversity-nairobi-pride-of-belonging-2026-an-exciting-celebration-tickets-2005518490793",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000010",
    slug: "dear-someone-book-launch-2026",
    title: "Dear Someone Book Launch",
    category: "Food and culture",
    description: "A book launch and meet-and-greet with Mutwa Marlène at Harambee House.",
    venue: "Harambee House, Loresho, Nairobi",
    county: "Nairobi",
    starts_at: "2026-12-29T17:00:00+03:00",
    ends_at: "2026-12-29T20:00:00+03:00",
    theme_hue: 0.33,
    external_registration_url:
      "https://www.eventbrite.com/e/dear-someone-book-launch-meet-greet-with-mutwa-marlene-tickets-2007101856683",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000011",
    slug: "amboseli-crossover-2026",
    title: "3 Days 2 Nights Amboseli Crossover",
    category: "Transport",
    description: "A New Year safari departing from KENCOM, with accommodation and game drives in Amboseli.",
    venue: "KENCOM departure point, Nairobi; destination: Amboseli",
    county: "Nairobi",
    starts_at: "2026-12-30T07:00:00+03:00",
    ends_at: "2027-01-01T15:00:00+03:00",
    theme_hue: 0.45,
    external_registration_url:
      "https://www.eventbrite.com/e/3-days-2-nights-amboseli-crossover-39500-tickets-2007330422329",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000012",
    slug: "afreqa-music-festival-2026",
    title: "AFREQA Music Festival",
    category: "Festival",
    description: "A New Year's Eve music festival at the Kenya Railway Museum.",
    venue: "Kenya Railway Museum, Nairobi",
    county: "Nairobi",
    starts_at: "2026-12-31T18:00:00+03:00",
    ends_at: "2027-01-01T06:00:00+03:00",
    theme_hue: 0.05,
    external_registration_url:
      "https://www.eventbrite.com/e/afreqa-music-festival-tickets-2005049742755",
  }),
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000013",
    slug: "beirut-after-dark-2026",
    title: "Beirut After Dark",
    category: "Nightlife",
    description: "A New Year's Eve event listed at Mezzé on the Deck rooftop in Hurlingham.",
    venue: "Mezzé on the Deck, Four Points by Sheraton, Hurlingham",
    county: "Nairobi",
    starts_at: "2026-12-31T20:00:00+03:00",
    ends_at: null,
    theme_hue: 0.98,
    external_registration_url: "https://tikiti.co.ke/e/beirut-after-dark",
  }),
];
