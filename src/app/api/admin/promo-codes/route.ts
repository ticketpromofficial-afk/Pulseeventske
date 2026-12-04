import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const [promoRes, affRes] = await Promise.all([
    supabaseAdmin
      .from("promo_codes")
      .select("*, events(id, title)")
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("affiliate_links")
      .select("*, events(id, title)")
      .order("created_at", { ascending: false }),
  ]);

  return NextResponse.json({
    success: true,
    promoCodes: promoRes.data || [],
    affiliates: affRes.data || [],
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  try {
    const body = await req.json();

    if (body.kind === "affiliate") {
      const { eventId, code, promoterName, promoterPhone, commissionPct = 10 } = body;
      if (!eventId || !code) {
        return NextResponse.json(
          { error: "eventId and promoter code are required" },
          { status: 400 }
        );
      }

      const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
      const { data, error } = await supabaseAdmin
        .from("affiliate_links")
        .insert({
          event_id: eventId,
          owner_id: guard.auth.user.id,
          code: cleanCode,
          promoter_name: promoterName || cleanCode,
          promoter_phone: promoterPhone || null,
          commission_pct: Math.max(0, Math.min(50, Number(commissionPct) || 0)),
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
        req,
      });

      return NextResponse.json({ success: true, affiliate: data });
    }

    // Create Promo Code
    const {
      code,
      eventId,
      discountType = "percent",
      discountValue,
      minAmountKes = 0,
      maxUses,
      expiresAt,
    } = body;

    if (!code || !discountValue) {
      return NextResponse.json(
        { error: "Code and discount value are required" },
        { status: 400 }
      );
    }

    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
    const { data, error } = await supabaseAdmin
      .from("promo_codes")
      .insert({
        code: cleanCode,
        event_id: eventId || null,
        discount_type: discountType === "fixed_kes" ? "fixed_kes" : "percent",
        discount_value: Math.max(1, Math.round(Number(discountValue))),
        min_amount_kes: Math.max(0, Math.round(Number(minAmountKes) || 0)),
        max_uses: maxUses ? Math.max(1, Math.round(Number(maxUses))) : null,
        expires_at: expiresAt || null,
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
      metadata: { discountType, discountValue },
      req,
    });

    return NextResponse.json({ success: true, promoCode: data });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;
  if (!supabaseAdmin) return NextResponse.json({ error: "DB error" }, { status: 500 });

  const { id, kind, isActive } = await req.json();
  const table = kind === "affiliate" ? "affiliate_links" : "promo_codes";

  const { error } = await supabaseAdmin
    .from(table)
    .update({ is_active: Boolean(isActive) })
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
