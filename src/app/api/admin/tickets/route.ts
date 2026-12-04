import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { generateTicketId, hashTicket } from "@/lib/tickets";
import { normalizeKenyanPhone } from "@/lib/mpesa";
import { sendTicketSMS } from "@/lib/notifications";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const eventId = req.nextUrl.searchParams.get("eventId");
  const status = req.nextUrl.searchParams.get("status");
  const page = Math.max(1, Number(req.nextUrl.searchParams.get("page")) || 1);
  const limit = Math.min(500, Math.max(10, Number(req.nextUrl.searchParams.get("limit")) || 500));
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabaseAdmin
    .from("tickets")
    .select(
      `*, events(id, title), ticket_tiers(id, name, price_kes), orders(id, mpesa_receipt, buyer_name)`,
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(from, to);

  if (eventId && eventId !== "all") query = query.eq("event_id", eventId);
  if (status && status !== "all") query = query.eq("status", status);

  const { data, error, count } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    tickets: data || [],
    total: count ?? (data || []).length,
    page,
    limit,
  });
}

/**
 * Issue complimentary / VIP tickets directly from Admin
 */
export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  try {
    const body = await req.json();
    const { eventId, tierId, phone, buyerName, quantity = 1, sendSms = true } = body;

    if (!eventId || !tierId || !phone) {
      return NextResponse.json(
        { error: "eventId, tierId, and phone are required" },
        { status: 400 }
      );
    }

    const norm = normalizeKenyanPhone(String(phone));
    if (!norm.isValid) {
      return NextResponse.json(
        { error: norm.error || "Invalid phone number" },
        { status: 400 }
      );
    }

    const qty = Math.max(1, Math.min(20, Number(quantity) || 1));

    const { data: ev } = await supabaseAdmin
      .from("events")
      .select("id, title")
      .eq("id", eventId)
      .maybeSingle();
    const { data: tier } = await supabaseAdmin
      .from("ticket_tiers")
      .select("id, name")
      .eq("id", tierId)
      .maybeSingle();

    if (!ev || !tier) {
      return NextResponse.json(
        { error: "Event or tier not found" },
        { status: 404 }
      );
    }

    const receipt = `COMP-${Date.now().toString(36).toUpperCase()}`;
    const { data: order, error: ordErr } = await supabaseAdmin
      .from("orders")
      .insert({
        buyer_id: guard.auth.user.id,
        buyer_name: buyerName || "Complimentary Guest",
        event_id: eventId,
        tier_id: tierId,
        order_type: "ticket",
        quantity: Math.min(10, qty),
        amount_kes: 0,
        phone: norm.phone,
        status: "paid",
        mpesa_receipt: receipt,
      })
      .select("id")
      .single();

    if (ordErr || !order) {
      return NextResponse.json(
        { error: ordErr?.message || "Failed to create comp order" },
        { status: 500 }
      );
    }

    const ticketRows = Array.from({ length: qty }).map(() => {
      const code = generateTicketId();
      return {
        order_id: order.id,
        event_id: eventId,
        tier_id: tierId,
        code,
        hash: hashTicket(code),
        phone: norm.phone,
        status: "valid",
      };
    });

    const { data: createdTickets, error: tErr } = await supabaseAdmin
      .from("tickets")
      .insert(ticketRows)
      .select();

    if (tErr) {
      return NextResponse.json({ error: tErr.message }, { status: 500 });
    }

    if (sendSms && createdTickets?.[0]) {
      sendTicketSMS({
        phone: norm.phone,
        eventTitle: ev.title,
        tierName: tier.name,
        ticketCode: createdTickets[0].code,
        receiptNumber: receipt,
      }).catch(() => {});
    }

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "ticket.comp_issued",
      entityType: "order",
      entityId: order.id,
      metadata: { eventId, tierId, quantity: qty, phone: norm.phone },
      req,
    });

    return NextResponse.json({
      success: true,
      tickets: createdTickets || [],
    });
  } catch (error) {
    console.error("Comp ticket error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
