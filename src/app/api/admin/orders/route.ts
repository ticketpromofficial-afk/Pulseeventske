import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const status = req.nextUrl.searchParams.get("status");
  const page = Math.max(1, Number(req.nextUrl.searchParams.get("page")) || 1);
  const limit = Math.min(500, Math.max(10, Number(req.nextUrl.searchParams.get("limit")) || 300));
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = supabaseAdmin
    .from("orders")
    .select(
      `*, events(id, title), ticket_tiers(id, name, price_kes)`,
      { count: "exact" }
    )
    .order("created_at", { ascending: false })
    .range(from, to);

  if (status && status !== "all") {
    query = query.eq("status", status);
  }

  const { data: orders, error, count } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const checkoutIds = (orders || [])
    .map((o) => o.checkout_request_id)
    .filter(Boolean);

  let paymentEventsMap: Record<string, unknown[]> = {};
  if (checkoutIds.length > 0) {
    const { data: peRows } = await supabaseAdmin
      .from("payment_events")
      .select("id, checkout_request_id, payload, received_at")
      .in("checkout_request_id", checkoutIds)
      .order("received_at", { ascending: false });

    for (const row of peRows || []) {
      const key = row.checkout_request_id as string;
      if (!paymentEventsMap[key]) paymentEventsMap[key] = [];
      paymentEventsMap[key].push(row);
    }
  }

  const enriched = (orders || []).map((o) => ({
    ...o,
    payment_events: o.checkout_request_id
      ? paymentEventsMap[o.checkout_request_id] || []
      : [],
  }));

  return NextResponse.json({
    success: true,
    orders: enriched,
    total: count ?? enriched.length,
    page,
    limit,
  });
}
