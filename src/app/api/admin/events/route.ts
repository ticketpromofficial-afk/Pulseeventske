import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { EVENT_CATEGORIES } from "@/lib/events-data";
import { sanitizeUrl } from "@/lib/sanitize";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const statusFilter = req.nextUrl.searchParams.get("status");
  let query = supabaseAdmin
    .from("events")
    .select(
      `*, ticket_tiers (*)`
    )
    .order("created_at", { ascending: false });

  if (guard.auth.profile.role === "organizer") {
    query = query.eq("organizer_id", guard.auth.user.id);
  }
  if (statusFilter && statusFilter !== "all") {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, events: data || [] });
}

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  try {
    const body = await req.json();
    const {
      title,
      category,
      description,
      venue,
      county,
      starts_at,
      ends_at,
      poster_url,
      theme_hue,
      status = "published",
      promo_level = 0,
      featured_override = false,
      event_format = "in_person",
      stream_url,
      promo_video_url,
      background_video_url,
      event_config = {},
      highlights = [],
      faqs = [],
      gate_instructions,
      tiers = [],
    } = body;

    if (!title || !category || !venue || !starts_at) {
      return NextResponse.json(
        { error: "Title, category, venue, and start date are required." },
        { status: 400 }
      );
    }

    const cleanTitle = String(title).trim().slice(0, 80);
    const slug =
      cleanTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)+/g, "") +
      "-" +
      Date.now().toString(36);

    const isAdmin = guard.auth.profile.role === "admin";
    const allowedStatus = isAdmin ? status : status === "draft" ? "draft" : "pending_review";

    const { data: ev, error: evErr } = await supabaseAdmin
      .from("events")
      .insert({
        organizer_id: guard.auth.user.id,
        slug,
        title: cleanTitle,
        category,
        description: description || "",
        venue,
        county: county || "Nairobi",
        starts_at,
        ends_at: ends_at || null,
        poster_url: sanitizeUrl(poster_url),
        theme_hue:
          typeof theme_hue === "number"
            ? theme_hue
            : EVENT_CATEGORIES[category] ?? 0,
        status: allowedStatus,
        promo_level: isAdmin ? Number(promo_level) || 0 : 0,
        featured_override: isAdmin ? Boolean(featured_override) : false,
        event_format: ["in_person", "online", "hybrid"].includes(event_format)
          ? event_format
          : "in_person",
        stream_url: sanitizeUrl(stream_url),
        event_config: {
          ...(event_config && typeof event_config === "object" ? event_config : {}),
          ...(sanitizeUrl(promo_video_url)
            ? { promoVideoUrl: sanitizeUrl(promo_video_url) }
            : {}),
          ...(sanitizeUrl(background_video_url)
            ? { backgroundVideoUrl: sanitizeUrl(background_video_url) }
            : {}),
        },
        highlights: Array.isArray(highlights) ? highlights : [],
        faqs: Array.isArray(faqs) ? faqs : [],
        gate_instructions: gate_instructions || null,
      })
      .select()
      .single();

    if (evErr || !ev) {
      return NextResponse.json(
        { error: evErr?.message || "Failed to create event" },
        { status: 500 }
      );
    }

    const tierRows =
      Array.isArray(tiers) && tiers.length > 0
        ? tiers.map(
            (t: {
              name: string;
              price_kes: number;
              capacity: number;
              perks?: string[];
              sales_start?: string | null;
              sales_end?: string | null;
              tier_type?: string;
              tickets_per_unit?: number;
              min_quantity?: number;
              max_quantity?: number;
              max_scans?: number;
              seating_zone?: string | null;
              group_discount_min_qty?: number | null;
              group_discount_pct?: number;
            }) => ({
              event_id: ev.id,
              name: String(t.name || "General Admission").slice(0, 60),
              price_kes: Math.max(0, Math.round(Number(t.price_kes) || 0)),
              capacity: Math.max(1, Math.round(Number(t.capacity) || 100)),
              sold: 0,
              reserved: 0,
              perks: Array.isArray(t.perks) ? t.perks : [],
              sales_start: t.sales_start || null,
              sales_end: t.sales_end || null,
              tier_type: t.tier_type || "general",
              tickets_per_unit: Math.max(1, Math.round(Number(t.tickets_per_unit) || 1)),
              min_quantity: Math.max(1, Math.round(Number(t.min_quantity) || 1)),
              max_quantity: Math.max(1, Math.round(Number(t.max_quantity) || 20)),
              max_scans: Math.max(1, Math.round(Number(t.max_scans) || 1)),
              seating_zone: t.seating_zone || null,
              group_discount_min_qty: t.group_discount_min_qty
                ? Math.max(2, Math.round(Number(t.group_discount_min_qty)))
                : null,
              group_discount_pct: Math.max(
                0,
                Math.min(90, Math.round(Number(t.group_discount_pct) || 0))
              ),
            })
          )
        : [
            {
              event_id: ev.id,
              name: "General Admission",
              price_kes: 1000,
              capacity: 100,
              sold: 0,
              reserved: 0,
              perks: ["General admission"],
            },
          ];

    const { data: createdTiers } = await supabaseAdmin
      .from("ticket_tiers")
      .insert(tierRows)
      .select();

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "event.created",
      entityType: "event",
      entityId: ev.id,
      metadata: { title: ev.title, status: ev.status },
      req,
    });

    return NextResponse.json({
      success: true,
      event: { ...ev, ticket_tiers: createdTiers || [] },
    });
  } catch (error) {
    console.error("POST /api/admin/events error:", error);
    return NextResponse.json(
      { error: "Failed to create event" },
      { status: 500 }
    );
  }
}
