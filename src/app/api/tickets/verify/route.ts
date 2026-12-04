import { NextRequest, NextResponse } from "next/server";
import { verifyTicket, parseQrPayload } from "@/lib/tickets";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { canUserAccessEvent } from "@/lib/access-control";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`ticket_verify:${ip}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { valid: false, reason: "Too many scan attempts. Wait a moment." },
      { status: 429 }
    );
  }

  // Gate verification requires authenticated admin, organizer, or gate_staff
  const guard = await requireRole(["admin", "organizer", "gate_staff"]);
  if (guard.errorResponse) {
    return NextResponse.json(
      { valid: false, reason: "Staff authentication required to verify tickets." },
      { status: guard.errorResponse.status }
    );
  }
  const auth = guard.auth;

  try {
    const body = await req.json();
    const rawCode = body.code ? String(body.code) : "";
    const parsed = parseQrPayload(rawCode);
    const code = parsed.code;
    const hash = body.hash ? String(body.hash) : parsed.hash;
    const gateName = body.gateName ? String(body.gateName).slice(0, 60) : "Main Gate";
    const expectedEventId =
      body.eventId && body.eventId !== "all" ? String(body.eventId) : null;
    const offlineSynced = Boolean(body.offlineTimestamp);

    if (!code) {
      return NextResponse.json(
        { valid: false, reason: "Ticket code is required" },
        { status: 400 }
      );
    }

    // Check HMAC signature if hash is supplied (and not a staff manual/sync marker)
    const isStaffManual =
      !hash || hash === "gate_scanner_pwa" || hash === "offline_sync";

    if (!isStaffManual) {
      if (!verifyTicket(code, hash)) {
        return NextResponse.json(
          {
            valid: false,
            reason:
              "Tampered or counterfeit ticket: cryptographic signature mismatch.",
          },
          { status: 400 }
        );
      }
    }

    if (supabaseAdmin) {
      // Pre-check event authorization & event scope before mutating ticket status
      const { data: ticketRow } = await supabaseAdmin
        .from("tickets")
        .select("id, event_id")
        .eq("code", code)
        .maybeSingle();

      if (!ticketRow) {
        return NextResponse.json(
          { valid: false, reason: "Ticket not found in system records." },
          { status: 404 }
        );
      }

      const allowed = await canUserAccessEvent(auth, ticketRow.event_id);
      if (!allowed) {
        await logAudit({
          actorId: auth.user.id,
          actorEmail: auth.user.email,
          action: "ticket.scan_forbidden",
          entityType: "ticket",
          entityId: code,
          metadata: { ticketEventId: ticketRow.event_id, gateName },
          req,
        });
        return NextResponse.json(
          {
            valid: false,
            reason: "Forbidden: you are not authorized to scan tickets for this event.",
          },
          { status: 403 }
        );
      }

      if (expectedEventId && ticketRow.event_id !== expectedEventId) {
        return NextResponse.json(
          {
            valid: false,
            reason: "Wrong event: this ticket belongs to a different event.",
          },
          { status: 400 }
        );
      }

      const { data: checkRes, error } = await supabaseAdmin.rpc(
        "check_in_ticket",
        {
          p_code: code,
          p_scanned_by: auth.user.id,
          p_gate_name: gateName,
          p_offline_synced: offlineSynced,
          p_expected_event_id: expectedEventId,
        }
      );

      if (error) {
        console.error("check_in_ticket RPC error:", error);
        return NextResponse.json(
          { valid: false, reason: "Verification service error." },
          { status: 500 }
        );
      }

      if (!checkRes?.valid) {
        const status = checkRes?.alreadyUsed
          ? 409
          : checkRes?.reason?.includes("void")
          ? 403
          : 404;
        return NextResponse.json(checkRes, { status });
      }

      await logAudit({
        actorId: auth.user.id,
        actorEmail: auth.user.email,
        action: "ticket.checked_in",
        entityType: "ticket",
        entityId: code,
        metadata: { gateName, offlineSynced, eventId: ticketRow.event_id },
        req,
      });

      return NextResponse.json(checkRes);
    }

    // Standalone fallback without DB
    return NextResponse.json({
      valid: true,
      message: "Ticket cryptographic signature valid.",
      ticket: { code, tierName: "General Admission" },
    });
  } catch (error) {
    console.error("Ticket verification error:", error);
    return NextResponse.json(
      { valid: false, reason: "Internal server error" },
      { status: 500 }
    );
  }
}
