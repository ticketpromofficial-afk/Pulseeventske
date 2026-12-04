import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const actionFilter = req.nextUrl.searchParams.get("action");
  let auditQuery = supabaseAdmin
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (actionFilter && actionFilter !== "all") {
    auditQuery = auditQuery.ilike("action", `%${actionFilter}%`);
  }

  const [auditRes, scansRes] = await Promise.all([
    auditQuery,
    supabaseAdmin
      .from("ticket_scans")
      .select("*, events(title), tickets(code)")
      .order("scanned_at", { ascending: false })
      .limit(100),
  ]);

  return NextResponse.json({
    success: true,
    auditLogs: auditRes.data || [],
    ticketScans: scansRes.data || [],
  });
}
