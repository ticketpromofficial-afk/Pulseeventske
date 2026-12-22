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
  event: Omit<KenyaSeedEvent, "promo_level" | "featured_override" | "event_format" | "fee_mode" | "organizer_verified" | "gate_instructions" | "highlights" | "faqs" | "tiers">
): KenyaSeedEvent => ({
  ...event,
  promo_level: 0,
  featured_override: false,
  event_format: "in_person",
  fee_mode: "pass_to_buyer",
  organizer_verified: false,
  gate_instructions: "",
  highlights: [],
  faqs: [],
  tiers: (() => {
    const tier = (
      name: string,
      price_kes: number,
      capacity: number,
      tier_type: KenyaSeedTier["tier_type"] = "general",
      tickets_per_unit = 1
    ): KenyaSeedTier => ({
      name,
      price_kes,
      compare_at_price_kes: null,
      badge_text: null,
      capacity,
      tier_type,
      tickets_per_unit,
      perks: [],
    });

    const configured: Record<string, KenyaSeedTier[]> = {
      "the-bag-christmas-special-2026": [
        tier("Single Pass", 4500, 300),
        tier("VIP Table of 6", 50000, 20, "group", 6),
      ],
      "mara-sugar-vs-muranga-seals-2026": [
        tier("Regular", 200, 1000),
        tier("VIP", 500, 100),
      ],
      "nairobi-social-and-political-walk-2026-12-21": [
        tier("General Admission", 1000, 100),
      ],
      "family-flani-experience-cocktail-party-2026": [
        tier("Advance", 1500, 250),
      ],
      "100-cities-project-nairobi-dinner-2026-12-25": [
        tier("Meetup Registration", 1500, 6),
      ],
      "zawadi-band-the-grove-2026-12-25": [
        tier("General Admission", 1000, 100),
      ],
      "mahanahim-encounter-season-1-2026-12-26": [
        tier("Free Registration", 0, 300),
      ],
      "sound-afrique-kilifi-2026": [
        tier("General Admission", 2500, 300),
      ],
      "unity-in-diversity-nairobi-2026": [
        tier("General Admission", 1000, 300),
      ],
      "dear-someone-book-launch-2026": [
        tier("Free Registration", 0, 50),
      ],
      "amboseli-crossover-2026": [
        tier("Resident (per person sharing)", 39500, 40),
      ],
      "afreqa-music-festival-2026": [
        tier("General Admission", 2500, 500),
      ],
      "beirut-after-dark-2026": [
        tier("Advance", 2000, 250),
      ],
    };

    return configured[event.slug] || [tier("General Admission", 1000, 100)];
  })(),
});

export const VERIFIED_KENYA_EVENTS: KenyaSeedEvent[] = [
  externalEvent({
    id: "e2000001-0000-4000-8000-000000000001",
    slug: "the-bag-christmas-special-2026",
    title: "The BAG Christmas Special",
    category: "Parties",
    description: "The BAG Christmas Special at VetLab Sports Club in Loresho, Nairobi.",
    poster_url:
      "https://hustle.imgix.net/31983/product/8613c3ab-5041-44c1-9855-5c66ba6bba56.jpg",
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
    poster_url:
      "https://www.ticketsasa.com/share-image/mara-sugar-fc-vs-muranga-seals.jpg?v=QmdD84A5UwS2qbDT-1797620749",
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
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1178211447%2F159378048099%2F1%2Foriginal.20260223-162532?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=cf8863a5dbe135f9c3a12da3e3dd688d",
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
    poster_url:
      "https://tikiti.co.ke/storage/posters/w960/01M8XAMRNYWDR1JZ4VY7DB3Q6V.webp",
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
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1152479563%2F2590974569761%2F1%2Foriginal.20251014-030410?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=db271c9281a8bc5259d018a2cf7bb930",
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
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1197906192%2F2936274003741%2F1%2Foriginal.20261113-092141?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.727&fp-y=0.468&s=81e5c5334798febd3d67b5fcd6cc5abe",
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
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1196513558%2F3019051246551%2F1%2Foriginal.20261024-194929?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.508&fp-y=0.269&s=53c0520f8e76b6c565e9ba7004e766d2",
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
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1194967635%2F3016400137791%2F1%2Foriginal.20261003-113915?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=c352de82101e8963196ba7fbee2db66d",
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
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1198768347%2F3018123274904%2F1%2Foriginal.20261127-034955?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=51d799138c8387dee9b0c058d8bb227c",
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
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1199977931%2F967962989443%2F1%2Foriginal.20261217-154435?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=a2fcc24c29ae0e4ba70140b505ebe0de",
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
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1200085374%2F269149396129%2F1%2Foriginal.20261219-045830?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.552&fp-y=0.617&s=54cd8342e82c1b0d7bb4bb908e5ae898",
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
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1198918463%2F3021724335100%2F1%2Foriginal.20261130-154133?w=640&auto=format%2Ccompress&q=75&sharp=10&rect=0%2C492%2C1080%2C540&s=15d6fdae7ee00fedfc548d4d143c82c6",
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
    poster_url:
      "https://tikiti.co.ke/storage/posters/w960/events/beirut-after-dark-rg-miles.webp",
    venue: "Mezzé on the Deck, Four Points by Sheraton, Hurlingham",
    county: "Nairobi",
    starts_at: "2026-12-31T20:00:00+03:00",
    ends_at: null,
    theme_hue: 0.98,
    external_registration_url: "https://tikiti.co.ke/e/beirut-after-dark",
  }),
];
