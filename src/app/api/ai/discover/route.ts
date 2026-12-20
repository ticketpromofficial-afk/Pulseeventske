import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { discoverEventsWithAI, type DiscoverEventCandidate } from "@/lib/ai";
import {
  FALLBACK_SEED_EVENTS,
  filterEndedEvents,
  getPublishedEvents,
} from "@/lib/events-data";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`ai_discover:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded. Try again in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as {
      query?: string;
      events?: DiscoverEventCandidate[];
    };
    const query = typeof body.query === "string" ? body.query.trim() : "";
    if (query.length < 2) {
      return NextResponse.json(
        { error: "Enter at least 2 characters to search with AI." },
        { status: 400 }
      );
    }

    let candidates: DiscoverEventCandidate[] = Array.isArray(body.events)
      ? body.events.slice(0, 40)
      : [];

    if (candidates.length === 0) {
      const { events } = await getPublishedEvents();
      const sourceEvents = events.length > 0 ? events : filterEndedEvents(FALLBACK_SEED_EVENTS);
      candidates = sourceEvents.map((e) => {
        const prices = (e.tiers || []).map((t) => Number(t.p || 0));
        const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
        const remaining = (e.tiers || []).reduce(
          (sum, t) => sum + Number(t.l || 0),
          0
        );
        return {
          id: e.id,
          slug: e.slug,
          title: e.title,
          category: e.cat,
          description: e.desc,
          venue: e.venue,
          county: e.county,
          starts_at: e.startsAt,
          event_format: e.eventFormat,
          min_price_kes: minPrice,
          remaining_tickets: remaining,
          featured: Boolean(e.featuredOverride || e.promo > 0),
        };
      });
    }

    const result = await discoverEventsWithAI(query, candidates);
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    console.error("POST /api/ai/discover error:", err);
    return NextResponse.json(
      { error: "AI discovery could not process this query." },
      { status: 500 }
    );
  }
}
