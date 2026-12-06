import { supabaseAdmin } from "@/lib/supabase/admin";
import { formatDate, formatDateRange } from "@/lib/format";
import { sanitizeUrl } from "@/lib/sanitize";
import { getSiteCms } from "@/lib/cms";
import type { FeeMode } from "@/lib/ticket-engine";

export interface PublicTier {
  id?: string;
  n: string;
  p: number;
  compareAtPriceKes?: number | null;
  badgeText?: string | null;
  l: number;
  capacity?: number;
  sold?: number;
  perks?: string[];
  salesStart?: string | null;
  salesEnd?: string | null;
  tierType?: string;
  ticketsPerUnit?: number;
  minQuantity?: number;
  maxQuantity?: number;
  maxScans?: number;
  validDays?: string[];
  seatingZone?: string | null;
  groupDiscountMinQty?: number | null;
  groupDiscountPct?: number;
}

export interface PublicEvent {
  id: string;
  slug: string;
  title: string;
  cat: string;
  date: string;
  startsAt: string;
  endsAt?: string | null;
  venue: string;
  county: string;
  hue: number;
  promo: number;
  posterUrl?: string | null;
  promoVideoUrl?: string | null;
  backgroundVideoUrl?: string | null;
  featuredOverride?: boolean;
  desc: string;
  eventFormat?: "in_person" | "online" | "hybrid";
  feeMode?: FeeMode;
  serviceFeePct?: number;
  organizerVerified?: boolean;
  recentBookingsCount?: number;
  eventConfig?: Record<string, unknown>;
  highlights?: string[];
  faqs?: { question: string; answer: string }[];
  tiers: PublicTier[];
}

export const EVENT_CATEGORIES: Record<string, number> = {
  Music: 0,
  Festival: 0.05,
  Conference: 0.35,
  Parties: 0.92,
  Nightlife: 0.98,
  Sports: 0.35,
  Comedy: 0.02,
  Transport: 0.45,
  Online: 0.62,
  "Food and culture": 0.33,
  Other: 0,
};

export const KENYAN_COUNTIES = [
  "All Counties",
  "Nairobi",
  "Mombasa",
  "Kwale",
  "Nakuru",
  "Kisumu",
  "Kiambu",
  "Uasin Gishu",
  "Kilifi",
] as const;

export type DateWindow = "all" | "today" | "weekend" | "month";

const DEFAULT_EVENT_DURATION_MS = 12 * 60 * 60 * 1000;

/**
 * Returns true once an event's end time (or startsAt + 12h fallback) has passed.
 */
export function isEventEnded(
  event: { startsAt: string; endsAt?: string | null },
  nowMs = Date.now()
): boolean {
  if (event.endsAt) {
    const endMs = new Date(event.endsAt).getTime();
    if (!isNaN(endMs)) return endMs < nowMs;
  }
  const startMs = new Date(event.startsAt).getTime();
  if (!isNaN(startMs)) {
    return startMs + DEFAULT_EVENT_DURATION_MS < nowMs;
  }
  return false;
}

/**
 * Generates a clean URL slug from an explicit slug or event title.
 */
export function buildEventSlug(
  rawSlug: string | undefined | null,
  fallbackTitle: string,
  appendUniqueSuffix = false
): string {
  const base = String(rawSlug || fallbackTitle || "event")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 72) || "event";
  return appendUniqueSuffix ? `${base}-${Date.now().toString(36)}` : base;
}

export function matchesDateWindow(startsAtIso: string, windowType: DateWindow): boolean {
  if (windowType === "all") return true;
  const dt = new Date(startsAtIso);
  if (isNaN(dt.getTime())) return true;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(startOfToday.getTime() + 86400000);

  if (windowType === "today") {
    return dt >= startOfToday && dt < endOfToday;
  }
  if (windowType === "weekend") {
    const day = now.getDay(); // 0=Sun .. 6=Sat
    const daysUntilFri = day <= 5 ? 5 - day : 6;
    const friStart = new Date(startOfToday.getTime() + (day >= 5 || day === 0 ? 0 : daysUntilFri) * 86400000);
    const sunEnd = new Date(friStart.getTime() + (day === 0 ? 1 : day === 6 ? 2 : 3) * 86400000);
    return dt >= friStart && dt < sunEnd;
  }
  if (windowType === "month") {
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    return dt >= startOfToday && dt < monthEnd;
  }
  return true;
}

export const FALLBACK_SEED_EVENTS: PublicEvent[] = [
  {
    id: "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
    slug: "ticket-promo-nairobi-festival-2026",
    title: "Nairobi Live Music Festival",
    cat: "Music",
    date: "26–28 Dec 2026",
    startsAt: "2026-12-26T14:00:00+03:00",
    endsAt: "2026-12-28T23:59:00+03:00",
    venue: "Uhuru Gardens, Nairobi",
    county: "Nairobi",
    hue: 0,
    promo: 2,
    desc: "Three days, four stages and a light show for 60,000 people. Benga, Afro-fusion and electronic acts under one sky.",
    tiers: [
      { n: "Saturday Day Pass", p: 1500, l: 240, perks: ["Saturday general admission", "Main stage access"] },
      { n: "3-Day Full Pass", p: 3500, l: 86, perks: ["Full 3-day access", "All stages", "Free shuttle from CBD"] },
      { n: "VIP Front Row", p: 9500, l: 12, perks: ["VIP elevated lounge", "Front-row pit", "Complimentary drinks"] },
    ],
  },
  {
    id: "b2c3d4e5-f6a7-8901-bcde-f12345678901",
    slug: "savanna-dev-ai-summit-2027",
    title: "Savanna Dev and AI Summit",
    cat: "Conference",
    date: "12 Feb 2027",
    startsAt: "2027-02-12T08:30:00+03:00",
    endsAt: "2027-02-12T18:00:00+03:00",
    venue: "KICC, Nairobi",
    county: "Nairobi",
    hue: 0.58,
    promo: 0,
    desc: "One day of talks, workshops and hiring for Kenyan builders. Meet founders, engineers and investors from across East Africa.",
    tiers: [
      { n: "Standard Delegate", p: 2500, l: 300, perks: ["Keynote access", "Expo floor", "Lunch included"] },
      { n: "Pro Workshop Pass", p: 6000, l: 90, perks: ["All keynotes", "Hands-on AI labs", "Investor networking mixer"] },
    ],
  },
  {
    id: "c3d4e5f6-a7b8-9012-cdef-123456789012",
    slug: "diani-sunset-beach-rave-2027",
    title: "Diani Sunset Beach Rave",
    cat: "Nightlife",
    date: "2 Jan 2027",
    startsAt: "2027-01-02T16:00:00+03:00",
    endsAt: "2027-01-03T06:00:00+03:00",
    venue: "Diani Beach, Kwale",
    county: "Kwale",
    hue: 0.83,
    promo: 0,
    desc: "Sunset sets on the sand, then a long night by the Indian Ocean. Shuttles run from Mombasa.",
    tiers: [
      { n: "Early Bird Entry", p: 1200, l: 40, perks: ["Sunset entry before 7 PM", "Beach stage"] },
      { n: "Regular Pass", p: 1800, l: 400, perks: ["All-night beach access", "Shuttle from Diani center"] },
    ],
  },
];

interface RawDbTier {
  id: string;
  name: string;
  price_kes: number;
  compare_at_price_kes?: number | null;
  badge_text?: string | null;
  capacity: number;
  sold?: number;
  reserved?: number;
  perks?: string[] | null;
  sales_start?: string | null;
  sales_end?: string | null;
  tier_type?: string | null;
  tickets_per_unit?: number | null;
  min_quantity?: number | null;
  max_quantity?: number | null;
  max_scans?: number | null;
  valid_days?: string[] | null;
  seating_zone?: string | null;
  group_discount_min_qty?: number | null;
  group_discount_pct?: number | null;
}

interface RawDbEvent {
  id: string;
  slug: string;
  title: string;
  category: string;
  description?: string | null;
  venue: string;
  county?: string | null;
  starts_at: string;
  ends_at?: string | null;
  poster_url?: string | null;
  theme_hue?: number | null;
  promo_level?: number | null;
  promo_until?: string | null;
  featured_override?: boolean | null;
  promo_video_url?: string | null;
  background_video_url?: string | null;
  event_format?: "in_person" | "online" | "hybrid" | null;
  fee_mode?: "pass_to_buyer" | "absorb" | null;
  organizer_verified?: boolean | null;
  event_config?: Record<string, unknown> | null;
  highlights?: string[] | null;
  faqs?: { question: string; answer: string }[] | null;
  ticket_tiers?: RawDbTier[] | null;
}

export function mapDbEvent(
  e: RawDbEvent,
  options?: { serviceFeePct?: number; recentBookingsCount?: number }
): PublicEvent {
  const start = new Date(e.starts_at);
  const end = e.ends_at ? new Date(e.ends_at) : null;
  const dateLabel = !isNaN(start.getTime())
    ? end && !isNaN(end.getTime()) && start.toDateString() !== end.toDateString()
      ? formatDateRange(e.starts_at, e.ends_at as string)
      : formatDate(e.starts_at)
    : "Upcoming";

  const rawTiers = Array.isArray(e.ticket_tiers) ? e.ticket_tiers : [];
  const tiers: PublicTier[] = rawTiers
    .map((t) => ({
      id: t.id,
      n: t.name,
      p: Number(t.price_kes) || 0,
      compareAtPriceKes:
        typeof t.compare_at_price_kes === "number" ? t.compare_at_price_kes : null,
      badgeText: t.badge_text || null,
      l: Math.max(0, Number(t.capacity) - Number(t.sold || 0) - Number(t.reserved || 0)),
      capacity: Number(t.capacity),
      sold: Number(t.sold || 0),
      perks: Array.isArray(t.perks) ? t.perks : [],
      salesStart: t.sales_start || null,
      salesEnd: t.sales_end || null,
      tierType: t.tier_type || "general",
      ticketsPerUnit: Number(t.tickets_per_unit || 1),
      minQuantity: Number(t.min_quantity || 1),
      maxQuantity: Number(t.max_quantity || 20),
      maxScans: Number(t.max_scans || 1),
      validDays: Array.isArray(t.valid_days) ? t.valid_days : [],
      seatingZone: t.seating_zone || null,
      groupDiscountMinQty: t.group_discount_min_qty ?? null,
      groupDiscountPct: Number(t.group_discount_pct || 0),
    }))
    .sort((a, b) => a.p - b.p);

  const promoExpired =
    e.promo_until && !isNaN(new Date(e.promo_until).getTime())
      ? new Date(e.promo_until).getTime() < Date.now()
      : false;

  const normalizedCat =
    Object.keys(EVENT_CATEGORIES).find(
      (k) => k.toLowerCase() === String(e.category || "").toLowerCase()
    ) || e.category;

  return {
    id: e.id,
    slug: e.slug,
    title: e.title,
    cat: normalizedCat,
    date: dateLabel,
    startsAt: e.starts_at,
    endsAt: e.ends_at || null,
    venue: e.venue,
    county: e.county || "Nairobi",
    hue: Number(e.theme_hue) || EVENT_CATEGORIES[normalizedCat] || 0,
    promo: promoExpired ? 0 : Number(e.promo_level) || 0,
    posterUrl: e.poster_url || null,
    promoVideoUrl: sanitizeUrl(
      e.promo_video_url ||
        (typeof e.event_config?.promoVideoUrl === "string"
          ? e.event_config.promoVideoUrl
          : null)
    ),
    backgroundVideoUrl: sanitizeUrl(
      e.background_video_url ||
        (typeof e.event_config?.backgroundVideoUrl === "string"
          ? e.event_config.backgroundVideoUrl
          : null)
    ),
    featuredOverride: Boolean(e.featured_override),
    desc: e.description || "",
    eventFormat: e.event_format || "in_person",
    feeMode: e.fee_mode === "absorb" ? "absorb" : "pass_to_buyer",
    serviceFeePct: options?.serviceFeePct ?? 5,
    organizerVerified: Boolean(e.organizer_verified),
    recentBookingsCount: options?.recentBookingsCount ?? 0,
    eventConfig: e.event_config || {},
    highlights: Array.isArray(e.highlights) ? e.highlights : [],
    faqs: Array.isArray(e.faqs) ? e.faqs : [],
    tiers: tiers.length > 0 ? tiers : [{ n: "General Admission", p: 1000, l: 100 }],
  };
}

const PUBLIC_EVENT_SELECT = `
  id, slug, title, category, description, venue, county, starts_at, ends_at,
  poster_url, theme_hue, promo_level, promo_until, featured_override,
  event_format, fee_mode, organizer_verified, event_config, highlights, faqs,
  ticket_tiers (
    id, name, price_kes, compare_at_price_kes, badge_text, capacity, sold, reserved, perks,
    sales_start, sales_end, tier_type, tickets_per_unit,
    min_quantity, max_quantity, max_scans, valid_days, seating_zone,
    group_discount_min_qty, group_discount_pct
  )
`;

const LEGACY_PUBLIC_EVENT_SELECT = `
  id, slug, title, category, description, venue, county, starts_at, ends_at,
  poster_url, theme_hue, promo_level, promo_until, featured_override,
  event_format, event_config, highlights, faqs,
  ticket_tiers (
    id, name, price_kes, capacity, sold, reserved, perks,
    sales_start, sales_end, tier_type, tickets_per_unit,
    min_quantity, max_quantity, max_scans, valid_days, seating_zone,
    group_discount_min_qty, group_discount_pct
  )
`;

async function getRecentBookingsByEvent(eventIds: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (!supabaseAdmin || eventIds.length === 0) return counts;
  try {
    const sinceIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const { data } = await supabaseAdmin
      .from("orders")
      .select("event_id, quantity")
      .in("event_id", eventIds)
      .eq("status", "paid")
      .eq("order_type", "ticket")
      .gte("created_at", sinceIso);
    for (const row of data || []) {
      if (!row.event_id) continue;
      counts.set(row.event_id, (counts.get(row.event_id) || 0) + Math.max(1, Number(row.quantity || 1)));
    }
  } catch {
    // non-blocking social proof enrichment
  }
  return counts;
}

export async function getPublishedEvents(filters?: {
  category?: string;
  search?: string;
  county?: string;
  includePast?: boolean;
}): Promise<{ events: PublicEvent[]; source: "supabase" | "memory" }> {
  const cms = await getSiteCms().catch(() => null);
  const serviceFeePct = Number(cms?.platform?.serviceFeePct ?? 5);

  if (supabaseAdmin) {
    const runQuery = async (selectClause: string) => {
      let query = supabaseAdmin!
        .from("events")
        .select(selectClause)
        .eq("status", "published")
        .order("featured_override", { ascending: false })
        .order("promo_level", { ascending: false })
        .order("starts_at", { ascending: true });

      if (filters?.category && filters.category !== "All") {
        query = query.ilike("category", filters.category);
      }
      if (filters?.county && filters.county !== "All") {
        query = query.ilike("county", `%${filters.county}%`);
      }
      if (filters?.search) {
        query = query.or(
          `title.ilike.%${filters.search}%,venue.ilike.%${filters.search}%,description.ilike.%${filters.search}%`
        );
      }
      return query;
    };

    try {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Events query timeout")), 3500);
        });
        let { data, error } = await Promise.race([
          runQuery(PUBLIC_EVENT_SELECT),
          timeoutPromise,
        ]);
        if (error && /column|does not exist/i.test(error.message || "")) {
          const legacyRes = await runQuery(LEGACY_PUBLIC_EVENT_SELECT);
          data = legacyRes.data;
          error = legacyRes.error;
        }
        if (!error && data) {
          const rawRows = data as unknown as RawDbEvent[];
          const recentMap = await getRecentBookingsByEvent(rawRows.map((r) => r.id));
          const mapped = rawRows.map((r) =>
            mapDbEvent(r, {
              serviceFeePct,
              recentBookingsCount: recentMap.get(r.id) || 0,
            })
          );
          const visible = filters?.includePast
            ? mapped
            : mapped.filter((ev) => !isEventEnded(ev));
          return {
            events: visible,
            source: "supabase",
          };
        }
      } finally {
        if (timer) clearTimeout(timer);
      }
    } catch (err) {
      console.error("getPublishedEvents Supabase error:", err);
    }

    // Never leak hardcoded demo seed events into a live Supabase-connected environment
    return {
      events: [],
      source: "supabase",
    };
  }

  return {
    events: FALLBACK_SEED_EVENTS.map((ev) => ({
      ...ev,
      feeMode: ev.feeMode || "pass_to_buyer",
      serviceFeePct,
    })),
    source: "memory",
  };
}

export async function getPublishedEventByIdOrSlug(
  idOrSlug: string
): Promise<PublicEvent | null> {
  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      idOrSlug
    );
  const cms = await getSiteCms().catch(() => null);
  const serviceFeePct = Number(cms?.platform?.serviceFeePct ?? 5);

  if (supabaseAdmin) {
    const runSingle = async (selectClause: string) => {
      const base = supabaseAdmin!
        .from("events")
        .select(selectClause)
        .eq("status", "published");
      return isUuid
        ? base.eq("id", idOrSlug).maybeSingle()
        : base.eq("slug", idOrSlug).maybeSingle();
    };

    try {
      let { data, error } = await runSingle(PUBLIC_EVENT_SELECT);
      if (error && /column|does not exist/i.test(error.message || "")) {
        const legacyRes = await runSingle(LEGACY_PUBLIC_EVENT_SELECT);
        data = legacyRes.data;
        error = legacyRes.error;
      }

      if (!error && data) {
        const raw = data as unknown as RawDbEvent;
        const recentMap = await getRecentBookingsByEvent([raw.id]);
        return mapDbEvent(raw, {
          serviceFeePct,
          recentBookingsCount: recentMap.get(raw.id) || 0,
        });
      }
    } catch (err) {
      console.error("getPublishedEventByIdOrSlug error:", err);
    }
  }

  const found =
    FALLBACK_SEED_EVENTS.find(
      (e) => e.id === idOrSlug || e.slug === idOrSlug
    ) || null;
  return found
    ? {
        ...found,
        feeMode: found.feeMode || "pass_to_buyer",
        serviceFeePct,
      }
    : null;
}
