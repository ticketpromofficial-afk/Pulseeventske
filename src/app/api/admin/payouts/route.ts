import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { getSiteCms } from "@/lib/cms";
import { normalizeKenyanPhone } from "@/lib/mpesa";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const isAdmin = guard.auth.profile.role === "admin";
  const cms = await getSiteCms();
  const feePct = Number(cms.platform.serviceFeePct) || 0;

  let eventsQuery = supabaseAdmin
    .from("events")
    .select("id, title, organizer_id")
    .order("starts_at", { ascending: false });

  if (!isAdmin) {
    eventsQuery = eventsQuery.eq("organizer_id", guard.auth.user.id);
  }

  const { data: events } = await eventsQuery;
  const eventIds = (events || []).map((e) => e.id);

  let orders: Array<{
    event_id: string;
    amount_kes: number;
    service_fee_kes?: number;
  }> = [];
  let payouts: Array<Record<string, unknown>> = [];

  if (eventIds.length > 0) {
    const [ordRes, payRes] = await Promise.all([
      supabaseAdmin
        .from("orders")
        .select("event_id, amount_kes, service_fee_kes")
        .in("event_id", eventIds)
        .eq("status", "paid")
        .eq("order_type", "ticket"),
      supabaseAdmin
        .from("payouts")
        .select("*, events(title)")
        .in("event_id", eventIds)
        .order("created_at", { ascending: false }),
    ]);
    orders = ordRes.data || [];
    payouts = payRes.data || [];
  }

  const summaries = (events || []).map((ev) => {
    const evOrders = orders.filter((o) => o.event_id === ev.id);
    const grossKes = evOrders.reduce((s, o) => s + Number(o.amount_kes || 0), 0);
    const feeKes = evOrders.reduce(
      (s, o) =>
        s +
        (o.service_fee_kes
          ? Number(o.service_fee_kes)
          : Math.round((Number(o.amount_kes || 0) * feePct) / 100)),
      0
    );
    const paidOutKes = payouts
      .filter((p) => p.event_id === ev.id && p.status === "paid")
      .reduce((s, p) => s + Number(p.net_kes || 0), 0);
    const netBalanceKes = Math.max(0, grossKes - feeKes - paidOutKes);

    return {
      eventId: ev.id,
      eventTitle: ev.title,
      organizerId: ev.organizer_id,
      grossKes,
      feeKes,
      paidOutKes,
      netBalanceKes,
    };
  });

  return NextResponse.json({
    success: true,
    summaries,
    payouts,
  });
}

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;
  if (!supabaseAdmin) return NextResponse.json({ error: "DB error" }, { status: 500 });

  const { eventId, organizerId, grossKes, feeKes, netKes, payoutPhone, mpesaReference, notes } =
    await req.json();

  if (!eventId || !payoutPhone || netKes === undefined) {
    return NextResponse.json(
      { error: "eventId, payoutPhone, and netKes are required" },
      { status: 400 }
    );
  }

  const norm = normalizeKenyanPhone(String(payoutPhone));
  if (!norm.isValid) {
    return NextResponse.json(
      { error: norm.error || "Invalid Kenyan M-Pesa number" },
      { status: 400 }
    );
  }

  const status = mpesaReference ? "paid" : "pending";
  const { data, error } = await supabaseAdmin
    .from("payouts")
    .insert({
      event_id: eventId,
      organizer_id: organizerId || null,
      gross_kes: Math.max(0, Math.round(Number(grossKes) || 0)),
      fee_kes: Math.max(0, Math.round(Number(feeKes) || 0)),
      net_kes: Math.max(0, Math.round(Number(netKes) || 0)),
      payout_phone: norm.phone,
      mpesa_reference: mpesaReference || null,
      status,
      notes: notes || null,
      paid_at: status === "paid" ? new Date().toISOString() : null,
    })
    .select("*, events(title)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actorId: guard.auth.user.id,
    actorEmail: guard.auth.user.email,
    action: "payout.recorded",
    entityType: "payout",
    entityId: data.id,
    metadata: { eventId, netKes, status, mpesaReference },
    req,
  });

  return NextResponse.json({ success: true, payout: data });
}

export async function PATCH(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;
  if (!supabaseAdmin) return NextResponse.json({ error: "DB error" }, { status: 500 });

  const { payoutId, status, mpesaReference } = await req.json();
  const { error } = await supabaseAdmin
    .from("payouts")
    .update({
      status,
      mpesa_reference: mpesaReference || undefined,
      paid_at: status === "paid" ? new Date().toISOString() : null,
    })
    .eq("id", payoutId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await logAudit({
    actorId: guard.auth.user.id,
    actorEmail: guard.auth.user.email,
    action: "payout.updated",
    entityType: "payout",
    entityId: payoutId,
    metadata: { status, mpesaReference },
    req,
  });

  return NextResponse.json({ success: true });
}
