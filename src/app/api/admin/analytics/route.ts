import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const [
    promosRes,
    affRes,
    ordersRes,
    notifRes,
    secAuditRes,
  ] = await Promise.all([
    supabaseAdmin
      .from("promo_codes")
      .select("id, code, used_count, discount_type, discount_value, is_active"),
    supabaseAdmin
      .from("affiliate_links")
      .select("id, code, promoter_name, uses_count, revenue_kes, commission_pct, is_active"),
    supabaseAdmin
      .from("orders")
      .select("id, status, amount_kes, discount_kes, promo_code, affiliate_code, recovery_sent_at"),
    supabaseAdmin
      .from("notification_logs")
      .select("id, status, channel"),
    supabaseAdmin
      .from("audit_logs")
      .select("id, action")
      .in("action", ["admin.unlock_denied", "ticket.scan_forbidden", "ticket.offline_conflict", "order.overbooked_refund_due"])
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const orders = ordersRes.data || [];
  const paidOrders = orders.filter((o) => o.status === "paid");
  const expiredOrders = orders.filter((o) => o.status === "expired");
  const recoverySent = orders.filter((o) => Boolean(o.recovery_sent_at)).length;
  const promoOrders = paidOrders.filter((o) => Boolean(o.promo_code));
  const affiliateOrders = paidOrders.filter((o) => Boolean(o.affiliate_code));

  const notifLogs = notifRes.data || [];
  const failedNotifications = notifLogs.filter((n) => n.status === "failed").length;

  return NextResponse.json({
    success: true,
    campaigns: {
      totalPromoCodes: (promosRes.data || []).length,
      promoConversions: promoOrders.length,
      promoRevenueKes: promoOrders.reduce((s, o) => s + Number(o.amount_kes || 0), 0),
      totalDiscountGivenKes: paidOrders.reduce((s, o) => s + Number(o.discount_kes || 0), 0),
      totalAffiliates: (affRes.data || []).length,
      affiliateConversions: affiliateOrders.length,
      affiliateRevenueKes: affiliateOrders.reduce((s, o) => s + Number(o.amount_kes || 0), 0),
      expiredOrdersCount: expiredOrders.length,
      recoverySentCount: recoverySent,
      overbookedCount: orders.filter((o) => o.status === "overbooked_refund_due").length,
    },
    health: {
      failedNotificationsCount: failedNotifications,
      totalNotificationsLogged: notifLogs.length,
      securityAlertsCount: (secAuditRes.data || []).length,
      recentSecurityAlerts: secAuditRes.data || [],
    },
  });
}
