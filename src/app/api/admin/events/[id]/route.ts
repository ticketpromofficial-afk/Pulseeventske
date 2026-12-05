import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { sanitizeUrl } from "@/lib/sanitize";
import { dispatchWaitlistAlerts } from "@/lib/waitlist";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { id } = await params;
  const isAdmin = guard.auth.profile.role === "admin";

  const { data: existing } = await supabaseAdmin
    .from("events")
    .select("id, organizer_id, status, event_config")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }
  if (!isAdmin && existing.organizer_id !== guard.auth.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const updateFields: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  const editableKeys = [
    "title",
    "category",
    "description",
    "venue",
    "county",
    "starts_at",
    "ends_at",
    "poster_url",
    "theme_hue",
    "event_format",
    "fee_mode",
    "stream_url",
    "event_config",
    "highlights",
    "faqs",
    "gate_instructions",
  ];

  for (const key of editableKeys) {
    if (body[key] !== undefined) {
      updateFields[key] =
        key === "poster_url" || key === "stream_url"
          ? sanitizeUrl(body[key])
          : body[key];
    }
  }

  if (body.promo_video_url !== undefined || body.background_video_url !== undefined) {
    const baseCfg =
      (existing.event_config as Record<string, unknown> | null) || {};
    const bodyCfg =
      (updateFields.event_config as Record<string, unknown> | undefined) || {};
    const nextCfg: Record<string, unknown> = {
      ...baseCfg,
      ...bodyCfg,
    };
    if (body.promo_video_url !== undefined) {
      nextCfg.promoVideoUrl = sanitizeUrl(body.promo_video_url);
    }
    if (body.background_video_url !== undefined) {
      nextCfg.backgroundVideoUrl = sanitizeUrl(body.background_video_url);
    }
    updateFields.event_config = nextCfg;
  }

  if (isAdmin) {
    if (body.status !== undefined) updateFields.status = body.status;
    if (body.promo_level !== undefined) updateFields.promo_level = body.promo_level;
    if (body.promo_until !== undefined) updateFields.promo_until = body.promo_until;
    if (body.featured_override !== undefined) {
      updateFields.featured_override = Boolean(body.featured_override);
    }
    if (body.organizer_verified !== undefined) {
      updateFields.organizer_verified = Boolean(body.organizer_verified);
    }
    if (body.rejection_reason !== undefined) {
      updateFields.rejection_reason = body.rejection_reason;
    }
  }

  const { data: updated, error } = await supabaseAdmin
    .from("events")
    .update(updateFields)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Upsert tiers if provided
  let capacityIncreased = false;
  if (Array.isArray(body.tiers)) {
    const { data: prevTiers } = await supabaseAdmin
      .from("ticket_tiers")
      .select("id, capacity")
      .eq("event_id", id);
    const prevCapById = new Map((prevTiers || []).map((pt) => [pt.id, Number(pt.capacity || 0)]));

    for (const t of body.tiers as Array<{
      id?: string;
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
    }>) {
      const cap = Math.max(1, Math.round(Number(t.capacity) || 1));
      if (t.id && cap > (prevCapById.get(t.id) || 0)) {
        capacityIncreased = true;
      } else if (!t.id) {
        capacityIncreased = true;
      }

      const tierPayload: Record<string, unknown> = {
        name: String(t.name || "Tier").slice(0, 60),
        price_kes: Math.max(0, Math.round(Number(t.price_kes) || 0)),
        capacity: cap,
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
      };
      if (t.compare_at_price_kes !== undefined) {
        tierPayload.compare_at_price_kes =
          t.compare_at_price_kes !== null && Number(t.compare_at_price_kes) > 0
            ? Math.round(Number(t.compare_at_price_kes))
            : null;
      }
      if (t.badge_text !== undefined) {
        tierPayload.badge_text = t.badge_text
          ? String(t.badge_text).trim().slice(0, 32)
          : null;
      }

      if (t.id) {
        await supabaseAdmin
          .from("ticket_tiers")
          .update(tierPayload)
          .eq("id", t.id)
          .eq("event_id", id);
      } else {
        await supabaseAdmin.from("ticket_tiers").insert({
          event_id: id,
          ...tierPayload,
          sold: 0,
          reserved: 0,
        });
      }
    }
  }

  if (capacityIncreased && updated.status === "published") {
    dispatchWaitlistAlerts({ eventId: id, limitPerRun: 25 }).catch(() => {});
  }

  if (Array.isArray(body.deleteTierIds) && body.deleteTierIds.length > 0) {
    await supabaseAdmin
      .from("ticket_tiers")
      .delete()
      .in("id", body.deleteTierIds)
      .eq("event_id", id)
      .eq("sold", 0);
  }

  const { data: tiers } = await supabaseAdmin
    .from("ticket_tiers")
    .select("*")
    .eq("event_id", id);

  await logAudit({
    actorId: guard.auth.user.id,
    actorEmail: guard.auth.user.email,
    action:
      body.status && body.status !== existing.status
        ? `event.status_${body.status}`
        : "event.updated",
    entityType: "event",
    entityId: id,
    metadata: { title: updated.title, status: updated.status },
    req,
  });

  return NextResponse.json({
    success: true,
    event: { ...updated, ticket_tiers: tiers || [] },
  });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { id } = await params;
  const isAdmin = guard.auth.profile.role === "admin";

  const { data: existing } = await supabaseAdmin
    .from("events")
    .select("id, organizer_id, ticket_tiers(sold)")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  if (!isAdmin) {
    if (existing.organizer_id !== guard.auth.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const tiers = Array.isArray(existing.ticket_tiers) ? existing.ticket_tiers : [];
    const totalSold = tiers.reduce(
      (sum: number, t: { sold?: number | null }) => sum + (Number(t.sold) || 0),
      0
    );
    if (totalSold > 0) {
      return NextResponse.json(
        {
          error:
            "Cannot delete an event with sold tickets. Contact Admin or cancel the event instead.",
        },
        { status: 409 }
      );
    }
  }

  const { error } = await supabaseAdmin.from("events").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await logAudit({
    actorId: guard.auth.user.id,
    actorEmail: guard.auth.user.email,
    action: "event.deleted",
    entityType: "event",
    entityId: id,
    req,
  });

  return NextResponse.json({ success: true });
}
