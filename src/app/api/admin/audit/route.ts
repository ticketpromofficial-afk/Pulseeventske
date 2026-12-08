import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { logAudit, requireRole } from "@/lib/auth";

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

export async function DELETE(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const tableParam = req.nextUrl.searchParams.get("table") === "scans" ? "ticket_scans" : "audit_logs";
  const id = req.nextUrl.searchParams.get("id")?.trim();
  const mode = req.nextUrl.searchParams.get("mode")?.trim();

  if (id) {
    const { error } = await supabaseAdmin.from(tableParam).delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true, deletedId: id, table: tableParam });
  }

  if (mode === "older_than_30d") {
    const cutoffIso = new Date(Date.now() - 30 * 86400 * 1000).toISOString();
    const dateCol = tableParam === "ticket_scans" ? "scanned_at" : "created_at";
    const { error } = await supabaseAdmin.from(tableParam).delete().lt(dateCol, cutoffIso);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: `${tableParam}.pruned`,
      entityType: tableParam,
      metadata: { mode, cutoffIso },
      req,
    });
    return NextResponse.json({ success: true, mode, table: tableParam });
  }

  if (mode === "all") {
    const { error } = await supabaseAdmin
      .from(tableParam)
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: `${tableParam}.cleared`,
      entityType: tableParam,
      metadata: { mode: "all" },
      req,
    });
    return NextResponse.json({ success: true, mode: "all", table: tableParam });
  }

  return NextResponse.json(
    { error: "Specify either id or mode (older_than_30d | all)." },
    { status: 400 }
  );
}
