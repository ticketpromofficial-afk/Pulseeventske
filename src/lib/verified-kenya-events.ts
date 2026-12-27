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
      "2026-new-years-eve-party-tigoni": [
        tier("General Admission (estimated)", 2500, 300),
      ],
      "aromatherapy-class-nairobi-2027-01-10": [
        tier("Workshop Pass (estimated)", 2500, 40),
      ],
      "lmi-leadership-celebration-2027": [
        tier("Registration", 2000, 150),
      ],
      "godless-corner-nairobi-2027-01-10": [
        tier("Community Meetup (estimated)", 500, 100),
      ],
      "odoo-academy-payroll-hr-nairobi-2027": [
        tier("Free Registration", 0, 100),
      ],
      "tour-embu-falls-2027-01-31": [
        tier("Tour Pass (estimated)", 1500, 50),
      ],
      "innovation-technology-bootcamp-nakuru-2027": [
        tier("Bootcamp Pass", 1500, 100, "multi_day"),
      ],
      "odoo-academy-crm-sales-nairobi-2027": [
        tier("Free Registration", 0, 100),
      ],
      "nairobi-tech-week-lab-zero-2027": [
        tier("Full Week (USD 500 equivalent)", 65000, 100, "multi_day"),
        tier("Demo Day Only (USD 75 equivalent)", 9750, 100),
      ],
      "east-africa-business-growth-ai-summit-2027": [
        tier("Summit Pass (estimated)", 1500, 200),
      ],
      "she-power-conference-nairobi-2027": [
        tier("Conference Pass (estimated)", 2500, 300),
      ],
      "afte-kenya-finance-trading-expo-2027": [
        tier("Expo Pass (estimated)", 2500, 500),
      ],
      "worldview-education-fair-nairobi-2027": [
        tier("Fair Pass (estimated)", 500, 300),
      ],
      "kpra-business-home-expo-2027": [
        tier("Expo Pass (estimated)", 500, 500),
      ],
      "godless-corner-nairobi-2027-02-14": [
        tier("Community Meetup (estimated)", 500, 100),
      ],
      "godless-corner-nairobi-2027-03-14": [
        tier("Community Meetup (estimated)", 500, 100),
      ],
      "aromatherapy-class-nairobi-2027-02-14": [
        tier("Workshop Pass (estimated)", 2500, 40),
      ],
      "aromatherapy-class-nairobi-2027-03-14": [
        tier("Workshop Pass (estimated)", 2500, 40),
      ],
      "zawadi-band-the-grove-2027-01-01": [
        tier("General Admission (estimated)", 1000, 100),
      ],
      "mahanahim-encounter-season-1-2027-01-02": [
        tier("Free Registration", 0, 300),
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
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000001",
    slug: "2026-new-years-eve-party-tigoni",
    title: "2026 New Year's Eve Party",
    category: "Parties",
    description: "Welcome 2027 with an in-person New Year's Eve celebration at Agikuyu Cultural Paradise in Tigoni. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1200207329%2F2999429032860%2F1%2Foriginal.20261221-141032?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.094&fp-y=0.29&s=9cd59a349e70f0b90c335b7829103d28",
    venue: "Agikuyu Cultural Paradise, Tigoni",
    county: "Kiambu",
    starts_at: "2026-12-31T16:00:00+03:00",
    ends_at: "2027-01-01T05:00:00+03:00",
    theme_hue: 0.92,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000002",
    slug: "aromatherapy-class-nairobi-2027-01-10",
    title: "Aromatherapy Class - January Session",
    category: "Health",
    description: "Learn to use essential oils and make massage oil, bath salts and body scrub at The Biblica Conference Centre. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1185798806%2F230620881299%2F1%2Foriginal.20260531-134702?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=3a5ac6b52e469a10a2eb7a70e67aaa83",
    venue: "The Biblica Conference Centre, Denis Pritt Road",
    county: "Nairobi",
    starts_at: "2027-01-10T14:00:00+03:00",
    ends_at: null,
    theme_hue: 0.62,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000003",
    slug: "lmi-leadership-celebration-2027",
    title: "LMI Leadership Celebration",
    category: "Business",
    description: "An afternoon of leadership stories, networking and celebration with LMI East Africa at Muthaiga Country Club. Organizer-listed registration price: KSh 2,000.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1198975922%2F2622355640271%2F1%2Foriginal.20261201-101802?w=640&auto=format%2Ccompress&q=75&sharp=10&rect=0%2C0%2C1880%2C940&s=162e862da769c7fb8a3a69e55bef9b7b",
    venue: "Muthaiga Country Club, 30 Muthaiga Road",
    county: "Nairobi",
    starts_at: "2027-01-19T16:00:00+03:00",
    ends_at: "2027-01-19T18:00:00+03:00",
    theme_hue: 0.35,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000004",
    slug: "godless-corner-nairobi-2027-01-10",
    title: "The Godless Corner - January Meetup",
    category: "Community",
    description: "A monthly discussion and networking meetup for Nairobi's non-religious community at Swiss-Belinn Nairobi. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1199195725%2F184713249715%2F1%2Foriginal.20261204-124819?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=96468c0665ecacd658d4762a8cb67946",
    venue: "Swiss-Belinn Nairobi, Kileleshwa",
    county: "Nairobi",
    starts_at: "2027-01-10T16:00:00+03:00",
    ends_at: null,
    theme_hue: 0.62,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000005",
    slug: "odoo-academy-payroll-hr-nairobi-2027",
    title: "Odoo Academy: Payroll & HR Training",
    category: "Technology",
    description: "A free, full-day hands-on session covering employee management, contracts, attendance, payroll and reporting at Standard Chartered Bank's Nairobi head office.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1183226498%2F249279770594%2F1%2Foriginal.20260428-142510?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.949&fp-y=0.514&s=a886664f84b82c76a1ba0f1d087f4831",
    venue: "Standard Chartered Bank Head Office, 48 Westlands Road",
    county: "Nairobi",
    starts_at: "2027-01-27T09:00:00+03:00",
    ends_at: "2027-01-27T17:00:00+03:00",
    theme_hue: 0.35,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000006",
    slug: "tour-embu-falls-2027-01-31",
    title: "Tour to Embu Falls",
    category: "Travel",
    description: "A three-hour guided outing to Embu Falls, meeting at Java Blue in Embu. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1200200795%2F3024051402337%2F1%2Foriginal.20261221-105103?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=a60f430a9128ee720fd7214a362529e3",
    venue: "Java Blue, Embu",
    county: "Embu",
    starts_at: "2027-01-31T10:00:00+03:00",
    ends_at: "2027-01-31T13:00:00+03:00",
    theme_hue: 0.45,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000007",
    slug: "innovation-technology-bootcamp-nakuru-2027",
    title: "Innovation & Technology Bootcamp 2027 | Nakuru",
    category: "Technology",
    description: "Two days of hands-on IoT, phone repair, problem-solving and tech entrepreneurship, hosted by Africa Tech Space and Rift Valley Institute of Business Studies. Organizer-listed participation fee: KSh 1,500.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1198141663%2F3021302991195%2F1%2Foriginal.20261117-081902?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=583778126b4307214bd0c63a3e762560",
    venue: "Biashara Centre, 4th Floor, Nakuru",
    county: "Nakuru",
    starts_at: "2027-01-21T08:00:00+03:00",
    ends_at: "2027-01-22T17:00:00+03:00",
    theme_hue: 0.35,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000008",
    slug: "odoo-academy-crm-sales-nairobi-2027",
    title: "Odoo Academy: CRM & Sales Training",
    category: "Technology",
    description: "A free, full-day Nairobi training on managing sales prospects and CRM workflows with Odoo at Standard Chartered Bank's head office.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1200206328%2F249279770594%2F1%2Foriginal.20261221-134708?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=e9865966b9c145a9bc0272d982b31f8a",
    venue: "Standard Chartered Bank Head Office, 48 Westlands Road",
    county: "Nairobi",
    starts_at: "2027-02-03T08:30:00+03:00",
    ends_at: "2027-02-03T17:00:00+03:00",
    theme_hue: 0.35,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000009",
    slug: "nairobi-tech-week-lab-zero-2027",
    title: "Nairobi Tech Week (Lab Zero)",
    category: "Technology",
    description: "Five hands-on days of robotics and AI for students at Nova Pioneer International School, ending with a student demo day. The organizer lists USD 500 for the full week and USD 75 for Demo Day; KES ticket prices are approximate conversions.",
    poster_url: "/posters/nairobi-tech-week-lab-zero-2027.svg",
    venue: "Nova Pioneer International School, Nairobi",
    county: "Nairobi",
    starts_at: "2027-02-22T09:00:00+03:00",
    ends_at: "2027-02-26T17:00:00+03:00",
    theme_hue: 0.35,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000010",
    slug: "east-africa-business-growth-ai-summit-2027",
    title: "East Africa Business Growth, AI & Digital Transformation Summit 2027",
    category: "Business",
    description: "A Nairobi summit for entrepreneurs, business leaders and technology professionals on regional growth and practical AI and digital-transformation strategies. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1199397078%2F2985323461227%2F1%2Foriginal.20261208-100039?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=c7c72c7e6137b16bdf8a95f371ce92e6",
    venue: "Westlands, Nairobi",
    county: "Nairobi",
    starts_at: "2027-03-18T09:00:00+03:00",
    ends_at: "2027-03-18T11:00:00+03:00",
    theme_hue: 0.35,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000011",
    slug: "she-power-conference-nairobi-2027",
    title: "She Power Conference 2027",
    category: "Business",
    description: "A Nairobi conference with opportunities to learn, network and pitch a business. The venue is to be confirmed by the organizer; TicketProm price is estimated.",
    poster_url: "/posters/she-power-conference-nairobi-2027.svg",
    venue: "Nairobi (venue to be confirmed)",
    county: "Nairobi",
    starts_at: "2027-03-20T08:00:00+03:00",
    ends_at: "2027-03-20T17:00:00+03:00",
    theme_hue: 0.92,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000012",
    slug: "afte-kenya-finance-trading-expo-2027",
    title: "Africa Finance & Trading Expo - AFTE Kenya 2027",
    category: "Business",
    description: "The two-day AFTE expo brings together Africa's Forex, crypto and fintech ecosystem at Sarit Expo Centre. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1198903596%2F2816023954691%2F1%2Foriginal.20261130-104924?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=7d935fb67997b140ef84f65643beb08c",
    venue: "The Sarit Expo Centre, Karuna Road",
    county: "Nairobi",
    starts_at: "2027-03-23T10:30:00+03:00",
    ends_at: "2027-03-24T18:00:00+03:00",
    theme_hue: 0.35,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000013",
    slug: "worldview-education-fair-nairobi-2027",
    title: "Worldview Education Fair 2027 - Nairobi",
    category: "Education",
    description: "Meet international university representatives, explore study-abroad options and learn about scholarship opportunities at Nairobi Serena Hotel. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1182313056%2F96675537591%2F1%2Foriginal.20260416-113154?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=4941af9c6c95cfb9106124259d55f916",
    venue: "Nairobi Serena Hotel, Kenyatta Avenue",
    county: "Nairobi",
    starts_at: "2027-03-20T12:00:00+03:00",
    ends_at: "2027-03-20T17:00:00+03:00",
    theme_hue: 0.35,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000014",
    slug: "kpra-business-home-expo-2027",
    title: "KPRA Business & Home Expo 2027",
    category: "Business",
    description: "A three-day property, business and home-solutions expo by the Kenya Professional Realtors Association at Garden City Mall. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1198319010%2F3021674364739%2F1%2Foriginal.20261119-135830?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=894b7e1b243af57a0d643fbc0493a8dd",
    venue: "Garden City Mall, Thika Road",
    county: "Nairobi",
    starts_at: "2027-03-19T09:00:00+03:00",
    ends_at: "2027-03-21T18:00:00+03:00",
    theme_hue: 0.35,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000015",
    slug: "godless-corner-nairobi-2027-02-14",
    title: "The Godless Corner - February Meetup",
    category: "Community",
    description: "The February edition of the monthly discussion and networking meetup for Nairobi's non-religious community at Swiss-Belinn Nairobi. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1199195725%2F184713249715%2F1%2Foriginal.20261204-124819?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=96468c0665ecacd658d4762a8cb67946",
    venue: "Swiss-Belinn Nairobi, Kileleshwa",
    county: "Nairobi",
    starts_at: "2027-02-14T16:00:00+03:00",
    ends_at: null,
    theme_hue: 0.62,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000016",
    slug: "godless-corner-nairobi-2027-03-14",
    title: "The Godless Corner - March Meetup",
    category: "Community",
    description: "The March edition of the monthly discussion and networking meetup for Nairobi's non-religious community at Swiss-Belinn Nairobi. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1199195725%2F184713249715%2F1%2Foriginal.20261204-124819?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=96468c0665ecacd658d4762a8cb67946",
    venue: "Swiss-Belinn Nairobi, Kileleshwa",
    county: "Nairobi",
    starts_at: "2027-03-14T16:00:00+03:00",
    ends_at: null,
    theme_hue: 0.62,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000017",
    slug: "aromatherapy-class-nairobi-2027-02-14",
    title: "Aromatherapy Class - February Session",
    category: "Health",
    description: "Learn to use essential oils and make massage oil, bath salts and body scrub at The Biblica Conference Centre. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1185798806%2F230620881299%2F1%2Foriginal.20260531-134702?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=3a5ac6b52e469a10a2eb7a70e67aaa83",
    venue: "The Biblica Conference Centre, Denis Pritt Road",
    county: "Nairobi",
    starts_at: "2027-02-14T14:00:00+03:00",
    ends_at: null,
    theme_hue: 0.62,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000018",
    slug: "aromatherapy-class-nairobi-2027-03-14",
    title: "Aromatherapy Class - March Session",
    category: "Health",
    description: "Learn to use essential oils and make massage oil, bath salts and body scrub at The Biblica Conference Centre. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1185798806%2F230620881299%2F1%2Foriginal.20260531-134702?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.5&fp-y=0.5&s=3a5ac6b52e469a10a2eb7a70e67aaa83",
    venue: "The Biblica Conference Centre, Denis Pritt Road",
    county: "Nairobi",
    starts_at: "2027-03-14T14:00:00+03:00",
    ends_at: null,
    theme_hue: 0.62,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000019",
    slug: "zawadi-band-the-grove-2027-01-01",
    title: "Zawadi Band at The Grove - January Session",
    category: "Music",
    description: "A saxophonist session by Zawadi Band at The Grove Restaurant on Riverside Drive. Ticket price is estimated because the organizer did not publish one.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1197906192%2F2936274003741%2F1%2Foriginal.20261113-092141?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.727&fp-y=0.468&s=81e5c5334798febd3d67b5fcd6cc5abe",
    venue: "The Grove Restaurant, Riverside Drive",
    county: "Nairobi",
    starts_at: "2027-01-01T18:00:00+03:00",
    ends_at: null,
    theme_hue: 0.12,
  }),
  externalEvent({
    id: "e3000001-0000-4000-8000-000000000020",
    slug: "mahanahim-encounter-season-1-2027-01-02",
    title: "Mahanahim Encounter Season 1 - January Session",
    category: "Community",
    description: "A church gathering at River Of Life Christian Fellowship in Thika. Free registration.",
    poster_url:
      "https://img.evbuc.com/https%3A%2F%2Fcdn.evbuc.com%2Fimages%2F1196513558%2F3019051246551%2F1%2Foriginal.20261024-194929?crop=focalpoint&fit=crop&w=640&auto=format%2Ccompress&q=75&sharp=10&fp-x=0.508&fp-y=0.269&s=53c0520f8e76b6c565e9ba7004e766d2",
    venue: "River Of Life Christian Fellowship, Makongeni Phase 10",
    county: "Kiambu",
    starts_at: "2027-01-02T13:00:00+03:00",
    ends_at: null,
    theme_hue: 0,
  }),
];
