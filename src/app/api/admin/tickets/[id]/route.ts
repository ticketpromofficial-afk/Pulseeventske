import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { sendTicketSMS } from "@/lib/notifications";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { id } = await params;
  const body = await req.json();
  const { action } = body as { action: "void" | "reinstate" | "resend_sms" };

  const { data: ticket, error } = await supabaseAdmin
    .from("tickets")
    .select("*, events(title), ticket_tiers(name), orders(mpesa_receipt)")
    .eq("id", id)
    .maybeSingle();

  if (error || !ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  if (action === "void") {
    await supabaseAdmin
      .from("tickets")
      .update({ status: "void" })
      .eq("id", id);
    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "ticket.voided",
      entityType: "ticket",
      entityId: ticket.code,
      req,
    });
    return NextResponse.json({ success: true, status: "void" });
  }

  if (action === "reinstate") {
    await supabaseAdmin
      .from("tickets")
      .update({ status: "valid", used_at: null })
      .eq("id", id);
    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "ticket.reinstated",
      entityType: "ticket",
      entityId: ticket.code,
      req,
    });
    return NextResponse.json({ success: true, status: "valid" });
  }

  if (action === "resend_sms") {
    const evObj = (Array.isArray(ticket.events) ? ticket.events[0] : ticket.events) as { title?: string } | null;
    const trObj = (Array.isArray(ticket.ticket_tiers) ? ticket.ticket_tiers[0] : ticket.ticket_tiers) as { name?: string } | null;
    const ordObj = (Array.isArray(ticket.orders) ? ticket.orders[0] : ticket.orders) as { mpesa_receipt?: string } | null;

    const smsRes = await sendTicketSMS({
      phone: ticket.phone,
      eventTitle: evObj?.title || "TicketProm Event",
      tierName: trObj?.name || "Pass",
      ticketCode: ticket.code,
      receiptNumber: ordObj?.mpesa_receipt || "VERIFIED",
    });

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "ticket.sms_resent",
      entityType: "ticket",
      entityId: ticket.code,
      metadata: { success: smsRes.success, simulated: smsRes.simulated },
      req,
    });

    return NextResponse.json({ success: true, sms: smsRes });
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
