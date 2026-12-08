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

  const { data, error } = await supabaseAdmin
    .from("promotions")
    .select("*, events(id, title, promo_level, promo_until)")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, promotions: data || [] });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const body = await req.json();
  const { promotionId, eventId, action } = body as {
    promotionId?: string;
    eventId?: string;
    action: "revoke" | "activate";
  };

  if (action === "revoke") {
    if (promotionId) {
      await supabaseAdmin
        .from("promotions")
        .update({ status: "cancelled" })
        .eq("id", promotionId);
    }
    if (eventId) {
      await supabaseAdmin
        .from("events")
        .update({ promo_level: 0, promo_until: null, featured_override: false })
        .eq("id", eventId);
    }
    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "promotion.revoked",
      entityType: "event",
      entityId: eventId || promotionId || "",
      req,
    });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const id = req.nextUrl.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ error: "Promotion id is required" }, { status: 400 });
  }

  const { error } = await supabaseAdmin.from("promotions").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await logAudit({
    actorId: guard.auth.user.id,
    actorEmail: guard.auth.user.email,
    action: "promotion.deleted",
    entityType: "promotion",
    entityId: id,
    req,
  });

  return NextResponse.json({ success: true, deletedId: id });
}
