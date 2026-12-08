import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { getSiteCms } from "@/lib/cms";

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

  const DASHBOARD_EVENT_SELECT = `id, slug, title, status, category, description, venue, county, starts_at, ends_at,
       poster_url, promo_level, promo_until, event_format, fee_mode, event_config, stream_url, gate_instructions, rejection_reason,
       ticket_tiers(id, name, price_kes, compare_at_price_kes, badge_text, capacity, sold, reserved, perks, sales_start, sales_end, tier_type, tickets_per_unit, max_scans, seating_zone, group_discount_min_qty, group_discount_pct)`;

  const LEGACY_DASHBOARD_EVENT_SELECT = `id, slug, title, status, category, description, venue, county, starts_at, ends_at,
       poster_url, promo_level, promo_until, event_format, event_config, stream_url, gate_instructions, rejection_reason,
       ticket_tiers(id, name, price_kes, capacity, sold, reserved, perks, sales_start, sales_end, tier_type, tickets_per_unit, max_scans, seating_zone, group_discount_min_qty, group_discount_pct)`;

  const buildEventsQuery = (selectClause: string) => {
    let q = supabaseAdmin!
      .from("events")
      .select(selectClause)
      .order("starts_at", { ascending: true });
    if (!isAdmin) {
      q = q.eq("organizer_id", guard.auth.user.id);
    }
    return q;
  };

  interface DashboardEventRow {
    id: string;
    title: string;
    promo_level?: number | null;
    [key: string]: unknown;
  }

  let { data: rawEvents, error: evErr } = await buildEventsQuery(DASHBOARD_EVENT_SELECT);
  if (evErr && /column|does not exist/i.test(evErr.message || "")) {
    const legacyRes = await buildEventsQuery(LEGACY_DASHBOARD_EVENT_SELECT);
    rawEvents = legacyRes.data;
    evErr = legacyRes.error;
  }
  if (evErr) {
    return NextResponse.json({ error: evErr.message }, { status: 500 });
  }

  const events = (rawEvents || []) as unknown as DashboardEventRow[];
  const eventIds = events.map((e) => e.id);
  if (eventIds.length === 0) {
    return NextResponse.json({
      success: true,
      role: guard.auth.profile.role,
      events: [],
      attendees: [],
      promoCodes: [],
      affiliates: [],
      staff: [],
      recentScans: [],
      payoutSummaries: [],
      payouts: [],
      sponsorships: [],
      stats: {
        grossRevenueKes: 0,
        netRevenueKes: 0,
        totalSold: 0,
        checkedInCount: 0,
        activePromos: 0,
      },
    });
  }

  const [
    ticketsRes,
    allOrdersRes,
    promosRes,
    affRes,
    staffRes,
    scansRes,
    payoutsRes,
    sponsorsRes,
    waitlistRes,
  ] = await Promise.all([
    supabaseAdmin
      .from("tickets")
      .select(
        `id, code, phone, status, used_at, scans_used, max_scans, seat_label, attendee_name, created_at, event_id,
         events(title),
         ticket_tiers(name, price_kes),
         orders(mpesa_receipt, amount_kes, buyer_name)`
      )
      .in("event_id", eventIds)
      .order("created_at", { ascending: false })
      .limit(500),
    supabaseAdmin
      .from("orders")
      .select("id, event_id, amount_kes, service_fee_kes, status, mpesa_receipt, recovery_sent_at")
      .in("event_id", eventIds)
      .eq("order_type", "ticket"),
    supabaseAdmin
      .from("promo_codes")
      .select("*, events(title)")
      .in("event_id", eventIds)
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("affiliate_links")
      .select("*, events(id, slug, title)")
      .in("event_id", eventIds)
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("event_staff")
      .select("id, event_id, user_id, role, gate_name, is_active, created_at, events(title), profiles!event_staff_user_id_fkey(full_name, email)")
      .in("event_id", eventIds)
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("ticket_scans")
      .select("id, gate_name, result, offline_synced, scanned_at, events(title), tickets(code)")
      .in("event_id", eventIds)
      .order("scanned_at", { ascending: false })
      .limit(100),
    supabaseAdmin
      .from("payouts")
      .select("*, events(title)")
      .in("event_id", eventIds)
      .order("created_at", { ascending: false }),
    isAdmin
      ? supabaseAdmin
          .from("sponsorship_applications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(50)
      : supabaseAdmin
          .from("sponsorship_applications")
          .select("*")
          .eq("organizer_id", guard.auth.user.id)
          .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("event_waitlist")
      .select("id, event_id")
      .in("event_id", eventIds),
  ]);

  const isSyntheticReceipt = (r?: string | null) =>
    Boolean(r && (/^SIM/i.test(r) || /^ADM\d+KE$/i.test(r)));

  const tickets = ticketsRes.data || [];
  const allTicketOrders = allOrdersRes.data || [];
  const paidOrders = allTicketOrders.filter(
    (o) =>
      o.status === "paid" &&
      !isSyntheticReceipt((o as { mpesa_receipt?: string | null }).mpesa_receipt)
  );
  const abandonedOrders = allTicketOrders.filter(
    (o) => o.status === "expired" || o.status === "failed"
  );
  const waitlistRows = waitlistRes.data || [];
  const payouts = payoutsRes.data || [];

  const attendees = tickets
    .filter((t) => {
      const ord = (Array.isArray(t.orders) ? t.orders[0] : t.orders) as {
        mpesa_receipt?: string;
      } | null;
      return !isSyntheticReceipt(ord?.mpesa_receipt);
    })
    .map((t) => {
      const ev = (Array.isArray(t.events) ? t.events[0] : t.events) as { title?: string } | null;
      const tier = (Array.isArray(t.ticket_tiers) ? t.ticket_tiers[0] : t.ticket_tiers) as { name?: string; price_kes?: number } | null;
      const ord = (Array.isArray(t.orders) ? t.orders[0] : t.orders) as { mpesa_receipt?: string; amount_kes?: number; buyer_name?: string } | null;
      return {
        id: t.id,
        code: t.code,
        name: t.attendee_name || ord?.buyer_name || "Guest Attendee",
        phone: t.phone,
        eventId: t.event_id,
        event: ev?.title || "Event",
        tier: tier?.name || "General",
        seatLabel: t.seat_label || null,
        scansUsed: t.scans_used || 0,
        maxScans: t.max_scans || 1,
        amount: tier?.price_kes ?? 0,
        receipt: ord?.mpesa_receipt || "N/A",
        status: t.status,
        usedAt: t.used_at,
        date: t.created_at,
      };
    });

  // Accurate net revenue computed directly from real paid ticket orders
  const grossRevenueKes = paidOrders.reduce(
    (sum, o) => sum + (Number(o.amount_kes) || 0),
    0
  );
  const grossByEvent: Record<string, number> = {};
  for (const o of paidOrders) {
    if (!o.event_id) continue;
    grossByEvent[o.event_id] = (grossByEvent[o.event_id] || 0) + (Number(o.amount_kes) || 0);
  }
  const totalFeeKes = paidOrders.reduce(
    (sum, o) =>
      sum +
      (o.service_fee_kes
        ? Number(o.service_fee_kes)
        : Math.round(((Number(o.amount_kes) || 0) * feePct) / 100)),
    0
  );

  const payoutSummaries = (events || []).map((ev) => {
    const evOrders = paidOrders.filter((o) => o.event_id === ev.id);
    const evGross = evOrders.reduce((s, o) => s + Number(o.amount_kes || 0), 0);
    const evFee = evOrders.reduce(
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
    return {
      eventId: ev.id,
      eventTitle: ev.title,
      grossKes: evGross,
      feeKes: evFee,
      paidOutKes,
      netBalanceKes: Math.max(0, evGross - evFee - paidOutKes),
    };
  });

  const nonVoidCount = attendees.filter((a) => a.status !== "void").length;

  return NextResponse.json({
    success: true,
    role: guard.auth.profile.role,
    events: events || [],
    attendees,
    promoCodes: promosRes.data || [],
    affiliates: affRes.data || [],
    staff: staffRes.data || [],
    recentScans: scansRes.data || [],
    payoutSummaries,
    payouts,
    sponsorships: sponsorsRes.data || [],
    stats: {
      grossRevenueKes,
      netRevenueKes: Math.max(0, grossRevenueKes - totalFeeKes),
      grossByEvent,
      totalSold: nonVoidCount,
      checkedInCount: attendees.filter((a) => a.status === "used" || a.scansUsed > 0).length,
      activePromos: (events || []).filter((e) => Number(e.promo_level) > 0).length,
    },
    funnel: {
      paidOrders: paidOrders.length,
      abandonedOrders: abandonedOrders.length,
      abandonedKes: abandonedOrders.reduce((s, o) => s + Number(o.amount_kes || 0), 0),
      recoveryNudgesSent: allTicketOrders.filter((o) => Boolean(o.recovery_sent_at)).length,
      waitlistLeads: waitlistRows.length,
      waitlistByEvent: waitlistRows.reduce<Record<string, number>>((acc, w) => {
        acc[w.event_id] = (acc[w.event_id] || 0) + 1;
        return acc;
      }, {}),
    },
  });
}
