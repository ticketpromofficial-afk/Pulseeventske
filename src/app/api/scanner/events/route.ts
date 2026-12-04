import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { getAuthorizedEventScope } from "@/lib/access-control";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireRole(["admin", "organizer", "gate_staff"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ success: true, events: [] });
  }

  const scope = await getAuthorizedEventScope(guard.auth);
  if (scope.scope === "list" && scope.eventIds.length === 0) {
    return NextResponse.json({ success: true, events: [] });
  }

  let query = supabaseAdmin
    .from("events")
    .select("id, title, venue, starts_at, status")
    .neq("status", "cancelled")
    .order("starts_at", { ascending: true });

  if (scope.scope === "list") {
    query = query.in("id", scope.eventIds);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, events: data || [] });
}
