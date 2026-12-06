import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { buildEventSlug, EVENT_CATEGORIES } from "@/lib/events-data";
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
      slug: rawSlug,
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
      organizer_verified = false,
      event_format = "in_person",
      fee_mode = "pass_to_buyer",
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
    const slug = rawSlug
      ? buildEventSlug(String(rawSlug), cleanTitle, false)
      : buildEventSlug(null, cleanTitle, true);

    if (rawSlug) {
      const { data: dupSlug } = await supabaseAdmin
        .from("events")
        .select("id")
        .eq("slug", slug)
        .maybeSingle();
      if (dupSlug) {
        return NextResponse.json(
          { error: `The URL slug "${slug}" is already used by another event.` },
          { status: 409 }
        );
      }
    }

    const isAdmin = guard.auth.profile.role === "admin";
    const allowedStatus = isAdmin ? status : status === "draft" ? "draft" : "pending_review";

    const baseInsertPayload: Record<string, unknown> = {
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
    };

    const extendedInsertPayload: Record<string, unknown> = {
      ...baseInsertPayload,
      fee_mode: fee_mode === "absorb" ? "absorb" : "pass_to_buyer",
      ...(isAdmin ? { organizer_verified: Boolean(organizer_verified) } : {}),
    };

    let { data: ev, error: evErr } = await supabaseAdmin
      .from("events")
      .insert(extendedInsertPayload)
      .select()
      .single();

    if (evErr && /column|does not exist/i.test(evErr.message || "")) {
      const retry = await supabaseAdmin
        .from("events")
        .insert(baseInsertPayload)
        .select()
        .single();
      ev = retry.data;
      evErr = retry.error;
    }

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
              compare_at_price_kes?: number | null;
              badge_text?: string | null;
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
              ...(t.compare_at_price_kes !== undefined &&
              t.compare_at_price_kes !== null &&
              Number(t.compare_at_price_kes) > 0
                ? { compare_at_price_kes: Math.round(Number(t.compare_at_price_kes)) }
                : {}),
              ...(t.badge_text
                ? { badge_text: String(t.badge_text).trim().slice(0, 32) }
                : {}),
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

    let { data: createdTiers, error: tierErr } = await supabaseAdmin
      .from("ticket_tiers")
      .insert(tierRows)
      .select();

    if (tierErr && /column|does not exist/i.test(tierErr.message || "")) {
      const legacyTierRows = tierRows.map((row) => {
        const copy = { ...row } as Record<string, unknown>;
        delete copy.compare_at_price_kes;
        delete copy.badge_text;
        return copy;
      });
      const retry = await supabaseAdmin
        .from("ticket_tiers")
        .insert(legacyTierRows)
        .select();
      createdTiers = retry.data;
      tierErr = retry.error;
    }

    if (tierErr) {
      return NextResponse.json(
        { error: `Event created, but tier setup failed: ${tierErr.message}` },
        { status: 500 }
      );
    }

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
