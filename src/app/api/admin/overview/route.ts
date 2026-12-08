import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { getPlatformReadiness } from "@/lib/readiness";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json(
      { error: "Supabase service role not configured" },
      { status: 500 }
    );
  }

  const [
    eventsRes,
    ordersRes,
    ticketsRes,
    promosRes,
    auditRes,
    scansRes,
  ] = await Promise.all([
    supabaseAdmin
      .from("events")
      .select("id, title, status, category, promo_level, starts_at, ticket_tiers(id, name, price_kes, capacity, sold, reserved)")
      .order("created_at", { ascending: false }),
    supabaseAdmin
      .from("orders")
      .select("id, order_type, amount_kes, status, mpesa_receipt, created_at, event_id")
      .order("created_at", { ascending: false })
      .limit(500),
    supabaseAdmin
      .from("tickets")
      .select("id, status, event_id, used_at, created_at")
      .limit(2000),
    supabaseAdmin
      .from("promotions")
      .select("id, package, amount_kes, paid, status, created_at")
      .limit(500),
    supabaseAdmin
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(25),
    supabaseAdmin
      .from("ticket_scans")
      .select("id, result, gate_name, scanned_at")
      .order("scanned_at", { ascending: false })
      .limit(25),
  ]);

  const events = eventsRes.data || [];
  const orders = ordersRes.data || [];
  const tickets = ticketsRes.data || [];
  const promos = promosRes.data || [];

  const isSyntheticReceipt = (r?: string | null) =>
    Boolean(r && (/^SIM/i.test(r) || /^ADM\d+KE$/i.test(r)));

  const verifiedPaidOrders = orders.filter(
    (o) => o.status === "paid" && !isSyntheticReceipt((o as { mpesa_receipt?: string | null }).mpesa_receipt)
  );
  const ticketRevenueKes = verifiedPaidOrders
    .filter((o) => !o.order_type || o.order_type === "ticket")
    .reduce((sum, o) => sum + (Number(o.amount_kes) || 0), 0);
  const promoRevenueKes = verifiedPaidOrders
    .filter((o) => o.order_type === "promotion")
    .reduce((sum, o) => sum + (Number(o.amount_kes) || 0), 0);
  const sponsorshipRevenueKes = verifiedPaidOrders
    .filter((o) => o.order_type === "sponsorship")
    .reduce((sum, o) => sum + (Number(o.amount_kes) || 0), 0);
  const resaleRevenueKes = verifiedPaidOrders
    .filter((o) => o.order_type === "resale")
    .reduce((sum, o) => sum + (Number(o.amount_kes) || 0), 0);

  const pendingReviews = events.filter((e) => e.status === "pending_review");
  const publishedEvents = events.filter((e) => e.status === "published");
  const activePromos = promos.filter((p) => p.status === "active" || p.paid);

  const checkedInCount = tickets.filter((t) => t.status === "used").length;
  const validCount = tickets.filter((t) => t.status === "valid").length;
  const totalCapacity = events.reduce((acc, ev) => {
    const tiers = Array.isArray(ev.ticket_tiers) ? ev.ticket_tiers : [];
    return acc + tiers.reduce((tAcc, t) => tAcc + (Number(t.capacity) || 0), 0);
  }, 0);
  const totalSold = events.reduce((acc, ev) => {
    const tiers = Array.isArray(ev.ticket_tiers) ? ev.ticket_tiers : [];
    return acc + tiers.reduce((tAcc, t) => tAcc + (Number(t.sold) || 0), 0);
  }, 0);

  const readiness = await getPlatformReadiness({
    publishedEventsCountOverride: publishedEvents.length,
  });

  return NextResponse.json({
    success: true,
    readiness,
    kpis: {
      grossRevenueKes:
        ticketRevenueKes + promoRevenueKes + sponsorshipRevenueKes + resaleRevenueKes,
      ticketRevenueKes,
      promoRevenueKes,
      sponsorshipRevenueKes,
      resaleRevenueKes,
      totalTicketsIssued: tickets.length,
      checkedInCount,
      validCount,
      totalSold,
      totalCapacity,
      publishedEventsCount: publishedEvents.length,
      pendingReviewsCount: pendingReviews.length,
      activePromosCount: activePromos.length,
      pendingOrdersCount: orders.filter((o) => o.status === "pending").length,
    },
    pendingReviews,
    events,
    recentAudit: auditRes.data || [],
    recentScans: scansRes.data || [],
  });
}
