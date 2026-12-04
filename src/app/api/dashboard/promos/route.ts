import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { canUserAccessEvent } from "@/lib/access-control";

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  try {
    const body = await req.json();
    const eventId = body.eventId ? String(body.eventId) : "";
    if (!eventId) {
      return NextResponse.json({ error: "eventId is required" }, { status: 400 });
    }

    const allowed = await canUserAccessEvent(guard.auth, eventId);
    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden: you do not manage this event." },
        { status: 403 }
      );
    }

    if (body.kind === "affiliate") {
      const cleanCode = String(body.code || "")
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, "");
      if (!cleanCode) {
        return NextResponse.json({ error: "Promoter code is required" }, { status: 400 });
      }

      const { data, error } = await supabaseAdmin
        .from("affiliate_links")
        .insert({
          event_id: eventId,
          owner_id: guard.auth.user.id,
          code: cleanCode,
          promoter_name: body.promoterName || cleanCode,
          promoter_phone: body.promoterPhone || null,
          commission_pct: Math.max(0, Math.min(50, Number(body.commissionPct) || 0)),
          is_active: true,
        })
        .select()
        .single();

      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      await logAudit({
        actorId: guard.auth.user.id,
        actorEmail: guard.auth.user.email,
        action: "affiliate.created",
        entityType: "affiliate_link",
        entityId: cleanCode,
        metadata: { eventId },
        req,
      });

      return NextResponse.json({ success: true, affiliate: data });
    }

    const cleanCode = String(body.code || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");
    const discountValue = Math.max(1, Math.round(Number(body.discountValue) || 0));
    if (!cleanCode || discountValue < 1) {
      return NextResponse.json(
        { error: "Code and positive discount value are required." },
        { status: 400 }
      );
    }

    const { data, error } = await supabaseAdmin
      .from("promo_codes")
      .insert({
        code: cleanCode,
        event_id: eventId,
        discount_type: body.discountType === "fixed_kes" ? "fixed_kes" : "percent",
        discount_value: discountValue,
        min_amount_kes: Math.max(0, Math.round(Number(body.minAmountKes) || 0)),
        max_uses: body.maxUses ? Math.max(1, Math.round(Number(body.maxUses))) : null,
        expires_at: body.expiresAt || null,
        is_active: true,
        created_by: guard.auth.user.id,
      })
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "promo_code.created",
      entityType: "promo_code",
      entityId: cleanCode,
      metadata: { eventId },
      req,
    });

    return NextResponse.json({ success: true, promoCode: data });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;
  if (!supabaseAdmin) return NextResponse.json({ error: "DB error" }, { status: 500 });

  const { id, kind, isActive } = await req.json();
  const table = kind === "affiliate" ? "affiliate_links" : "promo_codes";

  const { data: row } = await supabaseAdmin
    .from(table)
    .select("id, event_id")
    .eq("id", id)
    .maybeSingle();

  if (!row || !row.event_id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const allowed = await canUserAccessEvent(guard.auth, row.event_id);
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { error } = await supabaseAdmin
    .from(table)
    .update({ is_active: Boolean(isActive) })
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
