import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { getAuthorizedEventScope, isEventInScope } from "@/lib/access-control";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer", "gate_staff"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ success: true, tickets: [] });
  }

  const scope = await getAuthorizedEventScope(guard.auth);
  const eventId = req.nextUrl.searchParams.get("eventId");

  if (eventId && eventId !== "all") {
    if (!isEventInScope(scope, eventId)) {
      return NextResponse.json(
        { error: "Forbidden: you are not authorized to access this event's manifest." },
        { status: 403 }
      );
    }
  } else if (scope.scope === "list" && scope.eventIds.length === 0) {
    return NextResponse.json({ success: true, count: 0, tickets: [] });
  }

  let query = supabaseAdmin
    .from("tickets")
    .select(
      "code, hash, status, used_at, event_id, tier_id, ticket_tiers (name)"
    )
    .order("created_at", { ascending: false })
    .limit(5000);

  if (eventId && eventId !== "all") {
    query = query.eq("event_id", eventId);
  } else if (scope.scope === "list") {
    query = query.in("event_id", scope.eventIds);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const tickets = (data || []).map((t) => {
    const tierObj = (Array.isArray(t.ticket_tiers)
      ? t.ticket_tiers[0]
      : t.ticket_tiers) as { name?: string } | null;
    return {
      code: t.code,
      hash: t.hash,
      status: t.status,
      used_at: t.used_at,
      event_id: t.event_id,
      tier_id: t.tier_id,
      tier_name: tierObj?.name || "General Admission",
    };
  });

  return NextResponse.json({
    success: true,
    count: tickets.length,
    tickets,
  });
}
