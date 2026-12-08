import { supabaseAdmin } from "@/lib/supabase/admin";

export interface CmsHero {
  eyebrow: string;
  headlinePrefix: string;
  headlineHighlight: string;
  headlineSuffix: string;
  subtitle: string;
  primaryCta: string;
  secondaryCta: string;
  announcementActive: boolean;
  announcementText: string;
  announcementHref: string;
  takeoverEventId: string;
}

export interface CmsAboutStep {
  title: string;
  body: string;
}

export interface CmsAbout {
  heading: string;
  subtitle: string;
  missionHeading: string;
  missionBody: string;
  steps: CmsAboutStep[];
  contactEmail: string;
  contactPhone: string;
  location: string;
}

export interface CmsFooterSocial {
  label: string;
  url: string;
}

export interface CmsFooter {
  brandName: string;
  tagline: string;
  copyright: string;
  socials: CmsFooterSocial[];
}

export interface CmsPromoPackage {
  id: "boost" | "spotlight" | "takeover";
  name: string;
  level: number;
  price_kes: number;
  duration_days: number;
  features: string[];
  active: boolean;
}

export interface CmsFaq {
  question: string;
  answer: string;
}

export interface CmsPlatformSettings {
  autoPublishSubmissions: boolean;
  maintenanceMode: boolean;
  allowDemoCheckout: boolean;
  enableAbandonedRecovery?: boolean;
  serviceFeePct: number;
}

export interface CmsPartnerBrand {
  id: string;
  name: string;
  category: string;
  active: boolean;
  logoUrl?: string;
}

export interface CmsSponsorshipConfig {
  heading: string;
  subtitle: string;
  ctaLabel: string;
}

export interface SiteCmsData {
  hero: CmsHero;
  about: CmsAbout;
  footer: CmsFooter;
  promo_packages: CmsPromoPackage[];
  faqs: CmsFaq[];
  platform: CmsPlatformSettings;
  partners: CmsPartnerBrand[];
  sponsorship: CmsSponsorshipConfig;
}

export const DEFAULT_PARTNERS: CmsPartnerBrand[] = [
  { id: "mpesa", name: "M-Pesa", category: "Official Payments", active: true },
  { id: "safaricom", name: "Safaricom", category: "Telecom Partner", active: true },
  { id: "tusker", name: "Tusker", category: "Beverage Partner", active: true },
  { id: "cocacola", name: "Coca-Cola", category: "Refreshments", active: true },
  { id: "redbull", name: "Red Bull", category: "Stage & Energy", active: true },
  { id: "mastercard", name: "Mastercard", category: "Card Partner", active: true },
  { id: "visa", name: "Visa", category: "Global Payments", active: true },
  { id: "absa", name: "Absa Kenya", category: "Banking Partner", active: true },
  { id: "jameson", name: "Jameson", category: "Nightlife Partner", active: true },
  { id: "kcb", name: "KCB Bank", category: "Finance Partner", active: true },
  { id: "equity", name: "Equity Bank", category: "Banking Partner", active: true },
  { id: "kenyaairways", name: "Kenya Airways", category: "Official Airline", active: true },
  { id: "eabl", name: "EABL", category: "Hospitality Partner", active: true },
  { id: "chickeninn", name: "Chicken Inn", category: "Festival Dining", active: true },
  { id: "bolt", name: "Bolt", category: "Mobility Partner", active: true },
  { id: "ncba", name: "NCBA Bank", category: "Financial Partner", active: true },
];

export const DEFAULT_CMS: SiteCmsData = {
  hero: {
    eyebrow: "Nairobi • Mombasa • Diani • Nakuru • Kisumu • Eldoret",
    headlinePrefix: "Your ",
    headlineHighlight: "unforgettable experiences",
    headlineSuffix: " starts here.",
    subtitle:
      "Kenya's trusted stage for concerts and signature gatherings. Book official passes in seconds via M-Pesa with instant QR entry. Organizers sell out faster through protected resale and direct sponsor matching nationwide.",
    primaryCta: "Find events",
    secondaryCta: "List your event",
    announcementActive: false,
    announcementText: "Weekend passes are live across Nairobi and the Coast. Reserve early before tiers close.",
    announcementHref: "#events",
    takeoverEventId: "",
  },
  about: {
    heading: "About TicketProm",
    subtitle:
      "TicketProm connects fans with concerts, festivals, comedy nights, and conferences across all 47 counties.",
    missionHeading: "Why We Built TicketProm",
    missionBody:
      "Built for Kenyan event creators, venues, and guests: fast ticket sales via M-Pesa, smooth gate entry, and brand sponsorships in one place.",
    steps: [
      {
        title: "1. Pick Your Event",
        body: "Filter by county, weekend, or category, from Westlands rooftops to Diani sand.",
      },
      {
        title: "2. Book in Seconds",
        body: "Pick your pass tier, confirm on your phone, and receive your digital gate pass immediately.",
      },
      {
        title: "3. Sell Out Faster",
        body: "Organizers create an account, launch multi-tier passes, match with sponsors, and track revenue live.",
      },
    ],
    contactEmail: "hello@ticketprom.co.ke",
    contactPhone: "",
    location: "Nairobi, Kenya",
  },
  footer: {
    brandName: "TicketProm",
    tagline:
      "TicketProm is Kenya's ticketing, event promotion, and brand sponsorship platform.",
    copyright: "© 2026 TicketProm. All rights reserved.",
    socials: [
      { label: "X", url: "https://x.com" },
      { label: "IG", url: "https://instagram.com" },
      { label: "TK", url: "https://tiktok.com" },
      { label: "WA", url: "https://wa.me/13252024009" },
    ],
  },
  promo_packages: [
    {
      id: "boost",
      name: "Boost",
      level: 1,
      price_kes: 2000,
      duration_days: 7,
      features: [
        "Pinned #1 in your event category for 7 days",
        "High-trust Boosted Event badge on catalog cards",
        "Direct WhatsApp broadcast to active buyers",
      ],
      active: true,
    },
    {
      id: "spotlight",
      name: "Spotlight",
      level: 2,
      price_kes: 5000,
      duration_days: 14,
      features: [
        "Everything in Boost for 2 full weeks",
        "Featured on the homepage hero marquee",
        "Targeted social reel & email campaign push",
      ],
      active: true,
    },
    {
      id: "takeover",
      name: "Takeover",
      level: 3,
      price_kes: 15000,
      duration_days: 30,
      features: [
        "Everything in Spotlight for 30 days",
        "Your poster powers the 3D homepage hero",
        "Dedicated organizer concierge & influencer blast",
      ],
      active: true,
    },
  ],
  faqs: [
    {
      question: "How do I receive my ticket?",
      answer:
        "Right away via SMS, email, and WhatsApp as soon as your booking confirms, complete with a scannable digital gate pass.",
    },
    {
      question: "Can I transfer or share my ticket?",
      answer:
        "Yes, you can transfer your digital pass to another Kenyan phone number directly from your pass page. Each code admits one entry at the gate.",
    },
    {
      question: "How does event sponsorship matching work?",
      answer:
        "Submit your event deck, expected turnout, and budget in the Get Sponsors section. Our partnerships team reviews and matches qualified events with active beverage, telecom, and finance brands.",
    },
  ],
  platform: {
    autoPublishSubmissions: false,
    maintenanceMode: false,
    allowDemoCheckout: process.env.NODE_ENV !== "production",
    enableAbandonedRecovery: true,
    serviceFeePct: 0,
  },
  partners: DEFAULT_PARTNERS,
  sponsorship: {
    heading: "Get sponsors for your event",
    subtitle:
      "Strong events deserve backing beyond ticket sales. Share the crowd you bring, the room you curate, and the visibility partner brands receive. Our partnerships desk introduces vetted events directly to beverage, lifestyle, telecom, and finance brands across Kenya.",
    ctaLabel: "Submit Pitch",
  },
};

export const CMS_KEYS = [
  "hero",
  "about",
  "footer",
  "promo_packages",
  "faqs",
  "platform",
  "partners",
  "sponsorship",
] as const;

export type CmsKey = (typeof CMS_KEYS)[number];

/**
 * Loads merged CMS configuration from `site_settings` table in Supabase,
 * falling back cleanly to DEFAULT_CMS if unconfigured or unreachable.
 */
export async function getSiteCms(): Promise<SiteCmsData> {
  if (!supabaseAdmin) return DEFAULT_CMS;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const queryPromise = supabaseAdmin
      .from("site_settings")
      .select("key, value");
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("CMS query timeout")), 3500);
    });
    const { data, error } = await Promise.race([queryPromise, timeoutPromise]);

    if (error || !data || data.length === 0) {
      return DEFAULT_CMS;
    }

    const merged: SiteCmsData = {
      hero: { ...DEFAULT_CMS.hero },
      about: { ...DEFAULT_CMS.about },
      footer: { ...DEFAULT_CMS.footer },
      promo_packages: [...DEFAULT_CMS.promo_packages],
      faqs: [...DEFAULT_CMS.faqs],
      platform: { ...DEFAULT_CMS.platform },
      partners: [...DEFAULT_CMS.partners],
      sponsorship: { ...DEFAULT_CMS.sponsorship },
    };

    for (const row of data) {
      const k = row.key as CmsKey;
      const val = row.value;
      if (!val || typeof val !== "object") continue;

      if (k === "hero") {
        merged.hero = { ...DEFAULT_CMS.hero, ...val };
        if (merged.hero.headlineHighlight === "unforgettable Kenyan night") {
          merged.hero.headlinePrefix = DEFAULT_CMS.hero.headlinePrefix;
          merged.hero.headlineHighlight = DEFAULT_CMS.hero.headlineHighlight;
          merged.hero.headlineSuffix = DEFAULT_CMS.hero.headlineSuffix;
        }
        if (
          merged.hero.subtitle?.startsWith("Great nights shouldn't") ||
          merged.hero.subtitle?.startsWith("Skip the queues.") ||
          merged.hero.subtitle?.startsWith("Built for Kenya's biggest moments")
        ) {
          merged.hero.subtitle = DEFAULT_CMS.hero.subtitle;
        }
      }
      if (k === "about") {
        merged.about = { ...DEFAULT_CMS.about, ...val };
        const cleanPhone = (merged.about.contactPhone || "").replace(/\s+/g, "");
        if (cleanPhone === "+254700000000" || cleanPhone === "254700000000") {
          merged.about.contactPhone = "";
        }
      }
      if (k === "footer") {
        merged.footer = { ...DEFAULT_CMS.footer, ...val };
        if (merged.footer.copyright === "© 2026 TicketProm. Nairobi, Kenya.") {
          merged.footer.copyright = DEFAULT_CMS.footer.copyright;
        }
        if (Array.isArray(merged.footer.socials)) {
          merged.footer.socials = merged.footer.socials.map((item) =>
            item?.url?.includes("254700000000")
              ? { ...item, url: "https://wa.me/13252024009" }
              : item
          );
        }
      }
      if (k === "promo_packages" && Array.isArray(val)) {
        merged.promo_packages = val as CmsPromoPackage[];
      }
      if (k === "faqs" && Array.isArray(val)) {
        merged.faqs = val as CmsFaq[];
      }
      if (k === "platform") {
        merged.platform = { ...DEFAULT_CMS.platform, ...val };
      }
      if (k === "partners" && Array.isArray(val)) {
        merged.partners = val as CmsPartnerBrand[];
      }
      if (k === "sponsorship") {
        merged.sponsorship = { ...DEFAULT_CMS.sponsorship, ...val };
      }
    }

    return merged;
  } catch {
    return DEFAULT_CMS;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
