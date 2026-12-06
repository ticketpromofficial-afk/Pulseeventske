import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  generateAdminInsightsWithAI,
  type AdminInsightsSnapshot,
} from "@/lib/ai";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getPlatformReadiness } from "@/lib/readiness";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  const rl = checkRateLimit(`ai_insights:${guard.auth.user.id}`, 12, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many AI insight refreshes. Try again in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    let body: Partial<AdminInsightsSnapshot> = {};
    try {
      body = (await req.json()) as Partial<AdminInsightsSnapshot>;
    } catch {
      body = {};
    }

    let snapshot: AdminInsightsSnapshot | null =
      body.stats && Array.isArray(body.pendingSubmissions) && Array.isArray(body.activeEvents)
        ? (body as AdminInsightsSnapshot)
        : null;

    if (!snapshot && supabaseAdmin) {
      const [{ data: events }, { data: orders }, readiness] = await Promise.all([
        supabaseAdmin
          .from("events")
          .select("id, title, venue, county, starts_at, status, ticket_tiers(price_kes, capacity, sold)")
          .order("created_at", { ascending: false })
          .limit(60),
        supabaseAdmin
          .from("orders")
          .select("status, amount_kes")
          .order("created_at", { ascending: false })
          .limit(300),
        getPlatformReadiness(),
      ]);

      const allEvents = events || [];
      const allOrders = orders || [];
      const paidOrders = allOrders.filter((o) => o.status === "paid");

      const pendingSubmissions = allEvents
        .filter((e) => e.status === "pending_approval")
        .map((e) => {
          const tiers = Array.isArray(e.ticket_tiers) ? e.ticket_tiers : [];
          const prices = tiers.map((t: { price_kes?: number }) => Number(t.price_kes || 0));
          return {
            id: e.id,
            title: e.title,
            venue: e.venue,
            county: e.county,
            starts_at: e.starts_at,
            minPriceKes: prices.length ? Math.min(...prices) : 0,
            totalCapacity: tiers.reduce((s: number, t: { capacity?: number }) => s + Number(t.capacity || 0), 0),
          };
        });

      const activeEvents = allEvents
        .filter((e) => e.status === "published")
        .map((e) => {
          const tiers = Array.isArray(e.ticket_tiers) ? e.ticket_tiers : [];
          return {
            id: e.id,
            title: e.title,
            sold: tiers.reduce((s: number, t: { sold?: number }) => s + Number(t.sold || 0), 0),
            capacity: tiers.reduce((s: number, t: { capacity?: number }) => s + Number(t.capacity || 0), 0),
            revenueKes: tiers.reduce(
              (s: number, t: { sold?: number; price_kes?: number }) =>
                s + Number(t.sold || 0) * Number(t.price_kes || 0),
              0
            ),
          };
        });

      snapshot = {
        stats: {
          totalRevenue: paidOrders.reduce((s, o) => s + Number(o.amount_kes || 0), 0),
          ticketsSold: activeEvents.reduce((s, e) => s + e.sold, 0),
          publishedEvents: activeEvents.length,
          pendingEvents: pendingSubmissions.length,
          paidOrders: paidOrders.length,
          pendingOrders: allOrders.filter((o) => o.status === "pending").length,
          failedOrders: allOrders.filter((o) => o.status === "failed").length,
          expiredOrders: allOrders.filter((o) => o.status === "expired").length,
        },
        pendingSubmissions,
        activeEvents,
        readiness: {
          emailConfigured: readiness.emailConfigured,
          smsConfigured: readiness.smsConfigured,
          cronSecretConfigured: readiness.cronSecretConfigured,
        },
      };
    }

    if (!snapshot) {
      snapshot = {
        stats: {
          totalRevenue: 0,
          ticketsSold: 0,
          publishedEvents: 0,
          pendingEvents: 0,
          paidOrders: 0,
          pendingOrders: 0,
          failedOrders: 0,
          expiredOrders: 0,
        },
        pendingSubmissions: [],
        activeEvents: [],
      };
    }

    const insights = await generateAdminInsightsWithAI(snapshot);
    return NextResponse.json({ success: true, insights });
  } catch (err) {
    console.error("POST /api/ai/admin-insights error:", err);
    return NextResponse.json(
      { error: "Could not compute AI operational insights." },
      { status: 500 }
    );
  }
}
