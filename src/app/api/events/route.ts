import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAuthContext, logAudit } from "@/lib/auth";
import { getSiteCms } from "@/lib/cms";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { sanitizeUrl } from "@/lib/sanitize";
import {
  EVENT_CATEGORIES,
  FALLBACK_SEED_EVENTS,
  getPublishedEvents,
  mapDbEvent,
  matchesDateWindow,
  type DateWindow,
  type PublicEvent,
} from "@/lib/events-data";

export const dynamic = "force-dynamic";

declare global {
  var __pulseMemoryEvents: PublicEvent[] | undefined;
}

if (!globalThis.__pulseMemoryEvents) {
  globalThis.__pulseMemoryEvents = [...FALLBACK_SEED_EVENTS];
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const category = searchParams.get("category") || undefined;
    const search = searchParams.get("search") || undefined;
    const county = searchParams.get("county") || undefined;
    const dateWindow = (searchParams.get("when") || "all") as DateWindow;

    if (supabaseAdmin) {
      const { events, source } = await getPublishedEvents({
        category,
        search,
        county: county === "All Counties" ? undefined : county,
      });
      const filtered = events.filter((e) =>
        matchesDateWindow(e.startsAt, dateWindow)
      );
      return NextResponse.json({
        success: true,
        source,
        events: filtered,
      });
    }

    const memoryEvents = globalThis.__pulseMemoryEvents || FALLBACK_SEED_EVENTS;
    return NextResponse.json({
      success: true,
      source: "memory_seed",
      events: memoryEvents,
    });
  } catch (error) {
    console.error("GET /api/events error:", error);
    return NextResponse.json(
      { error: "Failed to load events" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`events_post:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many submissions. Please wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const {
      title,
      cat,
      date,
      venue,
      county,
      desc,
      price,
      capacity,
      email,
      tiers,
      posterUrl,
      promoVideoUrl,
      backgroundVideoUrl,
      event_format,
    } = body;

    const safePosterUrl = sanitizeUrl(posterUrl);
    const safePromoVideoUrl = sanitizeUrl(promoVideoUrl);
    const safeBgVideoUrl = sanitizeUrl(backgroundVideoUrl);

    if (!title || !cat || !venue) {
      return NextResponse.json(
        { error: "Title, category, and venue are required." },
        { status: 400 }
      );
    }

    const cleanTitle = String(title).trim().slice(0, 80);
    const cleanVenue = String(venue).trim().slice(0, 120);
    const cleanDesc = String(desc || "").trim().slice(0, 2000);
    const hue = EVENT_CATEGORIES[cat] ?? 0;
    const slug =
      cleanTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)+/g, "") +
      "-" +
      Date.now().toString(36);

    const auth = await getAuthContext();
    const cms = await getSiteCms();
    const isAdmin = auth?.profile.role === "admin";
    const isAdminOrOrganizer =
      isAdmin || auth?.profile.role === "organizer";

    if (supabaseAdmin && !isAdminOrOrganizer) {
      return NextResponse.json(
        {
          error:
            "Please create or sign into an Organizer account before listing an event.",
          requiresAuth: true,
        },
        { status: 401 }
      );
    }

    const initialStatus =
      isAdmin || cms.platform.autoPublishSubmissions
        ? "published"
        : "pending_review";

    if (supabaseAdmin) {
      const parsedDate = date
        ? new Date(date)
        : new Date(Date.now() + 14 * 86400000);
      const startsAt = !isNaN(parsedDate.getTime())
        ? parsedDate.toISOString()
        : new Date(Date.now() + 14 * 86400000).toISOString();

      const { data: dbEvent, error: eventErr } = await supabaseAdmin
        .from("events")
        .insert({
          organizer_id: auth?.user.id || null,
          title: cleanTitle,
          slug,
          category: cat,
          description: cleanDesc,
          venue: cleanVenue,
          county: county || cleanVenue.split(",").pop()?.trim() || "Nairobi",
          starts_at: startsAt,
          poster_url: safePosterUrl,
          theme_hue: hue,
          status: initialStatus,
          promo_level: 0,
          event_format: event_format || "in_person",
          event_config: {
            ...(safePromoVideoUrl ? { promoVideoUrl: safePromoVideoUrl } : {}),
            ...(safeBgVideoUrl ? { backgroundVideoUrl: safeBgVideoUrl } : {}),
          },
          submitted_by_email: email || auth?.user.email || null,
        })
        .select()
        .single();

      if (eventErr || !dbEvent) {
        console.error("Supabase insert event error:", eventErr);
        return NextResponse.json(
          { error: eventErr?.message || "Failed to save event" },
          { status: 500 }
        );
      }

      const tierInputs =
        Array.isArray(tiers) && tiers.length > 0
          ? tiers.map((t: { name?: string; price?: number; capacity?: number; perks?: string[] }) => ({
              event_id: dbEvent.id,
              name: String(t.name || "General Admission").slice(0, 60),
              price_kes: Math.max(0, Math.round(Number(t.price) || 0)),
              capacity: Math.max(1, Math.round(Number(t.capacity) || 100)),
              sold: 0,
              reserved: 0,
              perks: Array.isArray(t.perks) ? t.perks : [],
            }))
          : [
              {
                event_id: dbEvent.id,
                name: "General Admission",
                price_kes: Math.max(0, parseInt(String(price || 0), 10) || 0),
                capacity: Math.max(1, parseInt(String(capacity || 100), 10) || 100),
                sold: 0,
                reserved: 0,
                perks: ["General admission"],
              },
            ];

      const { data: dbTiers, error: tierErr } = await supabaseAdmin
        .from("ticket_tiers")
        .insert(tierInputs)
        .select();

      if (tierErr) {
        console.error("Supabase insert tier error:", tierErr);
      }

      await logAudit({
        actorId: auth?.user.id || null,
        actorEmail: email || auth?.user.email || "public_visitor",
        action: "event.submitted",
        entityType: "event",
        entityId: dbEvent.id,
        metadata: { title: cleanTitle, status: initialStatus },
        req,
      });

      const createdEvent = mapDbEvent({
        ...dbEvent,
        ticket_tiers: dbTiers || [],
      });

      return NextResponse.json({
        success: true,
        source: "supabase",
        status: initialStatus,
        requiresApproval: initialStatus === "pending_review",
        event: createdEvent,
      });
    }

    // Memory fallback when Supabase is unconfigured
    const priceNum = Math.max(0, parseInt(String(price || 0), 10) || 0);
    const capNum = Math.max(1, parseInt(String(capacity || 100), 10) || 100);
    const createdEvent: PublicEvent = {
      id: "e_" + Date.now().toString(36),
      slug,
      title: cleanTitle,
      cat,
      date: date || "Upcoming",
      startsAt: new Date().toISOString(),
      venue: cleanVenue,
      county: county || "Nairobi",
      hue,
      promo: 0,
      desc: cleanDesc,
      tiers: [{ n: "General", p: priceNum, l: capNum }],
    };

    globalThis.__pulseMemoryEvents?.unshift(createdEvent);

    return NextResponse.json({
      success: true,
      source: "memory",
      status: "published",
      requiresApproval: false,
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
