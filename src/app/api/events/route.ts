import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

interface PulseTier {
  id?: string;
  n: string;
  p: number;
  l: number;
}

interface PulseEvent {
  id: string;
  title: string;
  cat: string;
  date: string;
  venue: string;
  hue: number;
  promo: number;
  desc: string;
  tiers: PulseTier[];
}

const SEED_EVENTS: PulseEvent[] = [
  {
    id: "e1",
    title: "PULSE Nairobi Festival",
    cat: "Music",
    date: "Dec 26–28, 2026",
    venue: "Uhuru Gardens, Nairobi",
    hue: 0,
    promo: 2,
    desc: "Three days, four stages and a light show for 60,000 people. Benga, Afro-fusion and electronic acts under one sky.",
    tiers: [
      { n: "Saturday", p: 1500, l: 240 },
      { n: "3-Day Pass", p: 3500, l: 86 },
      { n: "VIP Front Row", p: 9500, l: 12 },
    ],
  },
  {
    id: "e2",
    title: "Savanna Dev and AI Summit",
    cat: "Conference",
    date: "Feb 12, 2027",
    venue: "KICC, Nairobi",
    hue: 0.58,
    promo: 0,
    desc: "One day of talks, workshops and hiring for Kenyan builders. Meet founders, engineers and investors from across East Africa.",
    tiers: [
      { n: "Standard", p: 2500, l: 300 },
      { n: "Pro with workshops", p: 6000, l: 90 },
      { n: "Startup table", p: 15000, l: 8 },
    ],
  },
  {
    id: "e3",
    title: "Diani Sunset Beach Rave",
    cat: "Nightlife",
    date: "Jan 2, 2027",
    venue: "Diani Beach, Kwale",
    hue: 0.83,
    promo: 0,
    desc: "Sunset sets on the sand, then a long night by the Indian Ocean. Shuttles run from Mombasa.",
    tiers: [
      { n: "Early bird", p: 1200, l: 40 },
      { n: "Regular", p: 1800, l: 400 },
      { n: "VIP cabana", p: 7500, l: 15 },
    ],
  },
];

// In-memory store for fallback / sandbox when Supabase credentials are not yet supplied
declare global {
  var __pulseMemoryEvents: PulseEvent[] | undefined;
}

if (!globalThis.__pulseMemoryEvents) {
  globalThis.__pulseMemoryEvents = [...SEED_EVENTS];
}

const memoryEvents = globalThis.__pulseMemoryEvents;

const CATS: Record<string, number> = {
  Music: 0,
  Conference: 0.58,
  Nightlife: 0.83,
  Sports: 0.33,
  Comedy: 0.12,
  "Food and culture": 0.07,
  Other: 0.7,
};

/**
 * GET /api/events
 * Returns live published events with atomic tier inventory from Supabase,
 * falling back gracefully to memory/seed events if Supabase is offline.
 */
export async function GET() {
  try {
    if (supabaseAdmin) {
      const { data: dbEvents, error } = await supabaseAdmin
        .from("events")
        .select(`
          id,
          title,
          category,
          description,
          venue,
          starts_at,
          ends_at,
          theme_hue,
          promo_level,
          ticket_tiers (
            id,
            name,
            price_kes,
            capacity,
            sold,
            reserved
          )
        `)
        .eq("status", "published")
        .order("promo_level", { ascending: false })
        .order("starts_at", { ascending: true });

      if (!error && dbEvents && dbEvents.length > 0) {
        const events: PulseEvent[] = dbEvents.map((e) => {
          const startDate = new Date(e.starts_at);
          const dateStr = !isNaN(startDate.getTime())
            ? startDate.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })
            : "Upcoming";

          const rawTiers = Array.isArray(e.ticket_tiers) ? e.ticket_tiers : [];
          const tiers: PulseTier[] = rawTiers.map((t: {
            id?: string;
            name: string;
            price_kes: number;
            capacity: number;
            sold?: number;
            reserved?: number;
          }) => ({
            id: t.id,
            n: t.name,
            p: t.price_kes,
            l: Math.max(0, t.capacity - (t.sold || 0) - (t.reserved || 0)),
          }));

          return {
            id: e.id,
            title: e.title,
            cat: e.category,
            date: dateStr,
            venue: e.venue,
            hue: Number(e.theme_hue) || 0,
            promo: Number(e.promo_level) || 0,
            desc: e.description || "",
            tiers: tiers.length > 0 ? tiers : [{ n: "General", p: 1000, l: 100 }],
          };
        });

        return NextResponse.json({
          success: true,
          source: "supabase",
          events,
        });
      }
    }

    return NextResponse.json({
      success: true,
      source: "memory_seed",
      events: memoryEvents,
    });
  } catch (error) {
    console.error("GET /api/events error:", error);
    return NextResponse.json({
      success: true,
      source: "fallback",
      events: memoryEvents,
    });
  }
}

/**
 * POST /api/events
 * Publishes a new event and creates its initial ticket tier in Supabase,
 * falling back gracefully to memory store if Supabase is offline.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { title, cat, date, venue, desc, price, capacity } = body;

    if (!title || !cat || !venue) {
      return NextResponse.json(
        { error: "Title, category, and venue are required." },
        { status: 400 }
      );
    }

    const priceNum = Math.max(0, parseInt(price, 10) || 0);
    const capNum = Math.max(1, parseInt(capacity, 10) || 100);
    const hue = CATS[cat] ?? 0;
    const slug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)+/g, "") +
      "-" +
      Date.now().toString(36);

    let createdEvent: PulseEvent;

    if (supabaseAdmin) {
      // 1. Insert into Supabase events
      const parsedDate = date ? new Date(date) : new Date(Date.now() + 14 * 86400000);
      const startsAt = !isNaN(parsedDate.getTime())
        ? parsedDate.toISOString()
        : new Date(Date.now() + 14 * 86400000).toISOString();

      const { data: dbEvent, error: eventErr } = await supabaseAdmin
        .from("events")
        .insert({
          title,
          slug,
          category: cat,
          description: desc || "",
          venue,
          starts_at: startsAt,
          theme_hue: hue,
          status: "published",
          promo_level: 0,
        })
        .select()
        .single();

      if (eventErr || !dbEvent) {
        console.error("Supabase insert event error:", eventErr);
      } else {
        // 2. Insert into ticket_tiers
        const { data: dbTier, error: tierErr } = await supabaseAdmin
          .from("ticket_tiers")
          .insert({
            event_id: dbEvent.id,
            name: "General Admission",
            price_kes: priceNum,
            capacity: capNum,
            sold: 0,
            reserved: 0,
          })
          .select()
          .single();

        if (tierErr) {
          console.error("Supabase insert tier error:", tierErr);
        }

        createdEvent = {
          id: dbEvent.id,
          title: dbEvent.title,
          cat: dbEvent.category,
          date: new Date(dbEvent.starts_at).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          }),
          venue: dbEvent.venue,
          hue,
          promo: 0,
          desc: dbEvent.description || "",
          tiers: [
            {
              id: dbTier?.id,
              n: dbTier?.name || "General Admission",
              p: dbTier?.price_kes || priceNum,
              l: dbTier?.capacity || capNum,
            },
          ],
        };

        // Also add to memory events cache for instant client sync
        memoryEvents.unshift(createdEvent);

        return NextResponse.json({
          success: true,
          source: "supabase",
          event: createdEvent,
        });
      }
    }

    // Fallback: in-memory store
    createdEvent = {
      id: "e_" + Date.now().toString(36),
      title,
      cat,
      date: date || new Date(Date.now() + 14 * 86400000).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      venue,
      hue,
      promo: 0,
      desc: desc || "",
      tiers: [{ n: "General", p: priceNum, l: capNum }],
    };

    memoryEvents.unshift(createdEvent);

    return NextResponse.json({
      success: true,
      source: "memory",
      event: createdEvent,
    });
  } catch (error) {
    console.error("POST /api/events error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
