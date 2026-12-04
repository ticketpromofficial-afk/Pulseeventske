import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { canUserAccessEvent } from "@/lib/access-control";
import { parseQrPayload } from "@/lib/tickets";

interface OfflineScanInput {
  code: string;
  gateName?: string;
  eventId?: string;
  timestamp?: string;
}

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer", "gate_staff"]);
  if (guard.errorResponse) return guard.errorResponse;
  const auth = guard.auth;

  if (!supabaseAdmin) {
    return NextResponse.json({ success: true, results: [], conflicts: [] });
  }

  try {
    const body = await req.json();
    const rawScans: OfflineScanInput[] = Array.isArray(body.scans)
      ? body.scans
      : body.code
      ? [
          {
            code: String(body.code),
            gateName: body.gateName ? String(body.gateName) : undefined,
            eventId: body.eventId ? String(body.eventId) : undefined,
            timestamp: body.offlineTimestamp ? String(body.offlineTimestamp) : undefined,
          },
        ]
      : [];

    const results: Array<{
      code: string;
      synced: boolean;
      conflict: boolean;
      status: string;
      message: string;
    }> = [];
    const conflicts: Array<{ code: string; reason: string; usedAt?: string }> = [];

    for (const item of rawScans.slice(0, 100)) {
      const parsed = parseQrPayload(String(item.code || ""));
      const code = parsed.code;
      if (!code) continue;

      const gateName = item.gateName
        ? String(item.gateName).slice(0, 60)
        : "Offline Gate";

      const { data: ticketRow } = await supabaseAdmin
        .from("tickets")
        .select("id, event_id")
        .eq("code", code)
        .maybeSingle();

      if (!ticketRow) {
        results.push({
          code,
          synced: true,
          conflict: false,
          status: "invalid",
          message: "Ticket not found",
        });
        continue;
      }

      const allowed = await canUserAccessEvent(auth, ticketRow.event_id);
      if (!allowed) {
        results.push({
          code,
          synced: false,
          conflict: false,
          status: "forbidden",
          message: "Not authorized for this event",
        });
        continue;
      }

      const expectedEventId =
        item.eventId && item.eventId !== "all" ? item.eventId : null;

      const { data: checkRes, error } = await supabaseAdmin.rpc(
        "check_in_ticket",
        {
          p_code: code,
          p_scanned_by: auth.user.id,
          p_gate_name: gateName,
          p_offline_synced: true,
          p_expected_event_id: expectedEventId,
        }
      );

      if (error) {
        results.push({
          code,
          synced: false,
          conflict: false,
          status: "error",
          message: error.message,
        });
        continue;
      }

      if (checkRes?.conflict || checkRes?.alreadyUsed) {
        const reason =
          checkRes.reason ||
          `Offline conflict: already admitted at ${checkRes.usedAt || "another gate"}`;
        conflicts.push({ code, reason, usedAt: checkRes.usedAt });
        await logAudit({
          actorId: auth.user.id,
          actorEmail: auth.user.email,
          action: "ticket.offline_conflict",
          entityType: "ticket",
          entityId: code,
          metadata: {
            gateName,
            offlineTimestamp: item.timestamp,
            usedAt: checkRes.usedAt,
          },
          req,
        });
        results.push({
          code,
          synced: true,
          conflict: true,
          status: "offline_conflict",
          message: reason,
        });
      } else if (checkRes?.valid) {
        results.push({
          code,
          synced: true,
          conflict: false,
          status: "valid",
          message: checkRes.message || "Synced",
        });
      } else {
        results.push({
          code,
          synced: true,
          conflict: false,
          status: "rejected",
          message: checkRes?.reason || "Rejected",
        });
      }
    }

    return NextResponse.json({
      success: true,
      processed: results.length,
      conflicts,
      results,
    });
  } catch (err) {
    console.error("Offline sync error:", err);
    return NextResponse.json({ error: "Sync failed" }, { status: 500 });
  }
}
