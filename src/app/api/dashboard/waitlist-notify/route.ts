import { NextRequest, NextResponse } from "next/server";
import { requireRole, logAudit } from "@/lib/auth";
import { canUserAccessEvent } from "@/lib/access-control";
import { dispatchWaitlistAlerts } from "@/lib/waitlist";

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const { eventId } = await req.json();
    if (!eventId) {
      return NextResponse.json({ error: "eventId is required" }, { status: 400 });
    }

    const allowed = await canUserAccessEvent(guard.auth, String(eventId));
    if (!allowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const res = await dispatchWaitlistAlerts({
      eventId: String(eventId),
      limitPerRun: 50,
    });

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "waitlist.manual_notify",
      entityType: "event",
      entityId: String(eventId),
      metadata: { notifiedCount: res.notifiedCount },
      req,
    });

    return NextResponse.json({
      success: true,
      notifiedCount: res.notifiedCount,
      message:
        res.notifiedCount > 0
          ? `Sent SMS alerts to ${res.notifiedCount} waitlisted fan${res.notifiedCount === 1 ? "" : "s"}.`
          : "No un-notified waitlist leads with open ticket capacity right now.",
    });
  } catch {
    return NextResponse.json({ error: "Failed to notify waitlist" }, { status: 500 });
  }
}
