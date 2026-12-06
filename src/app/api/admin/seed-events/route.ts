import { NextRequest, NextResponse } from "next/server";
import { requireRole, logAudit } from "@/lib/auth";
import { seedKenya30Events } from "@/lib/seed-kenya-events";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const summary = await seedKenya30Events();
    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "admin.seed_kenya_events",
      entityType: "event",
      metadata: summary,
      req,
    });
    return NextResponse.json({ success: true, ...summary });
  } catch (err) {
    console.error("POST /api/admin/seed-events error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to seed events" },
      { status: 500 }
    );
  }
}
