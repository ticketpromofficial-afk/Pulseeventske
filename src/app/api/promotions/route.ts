import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

const PROMO_TIERS: Record<string, { name: string; price: number; level: number }> = {
  boost: { name: "Boost", price: 2000, level: 1 },
  spotlight: { name: "Spotlight", price: 5000, level: 2 },
  takeover: { name: "Takeover", price: 15000, level: 3 },
};

export async function GET() {
  return NextResponse.json({ packages: Object.entries(PROMO_TIERS).map(([id, t]) => ({ id, ...t })) });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { packageId, eventId, receipt } = body;

    if (!packageId || !eventId) {
      return NextResponse.json(
        { error: "packageId and eventId are required" },
        { status: 400 }
      );
    }

    const pkgKey = String(packageId).toLowerCase();
    const pkg = PROMO_TIERS[pkgKey];
    if (!pkg) {
      return NextResponse.json({ error: "Invalid package. Choose boost, spotlight, or takeover." }, { status: 400 });
    }

    // 1. Update Supabase if available
    if (supabaseAdmin) {
      const { error: updateErr } = await supabaseAdmin
        .from("events")
        .update({
          promo_level: pkg.level,
          promo_until: new Date(Date.now() + 7 * 86400000).toISOString(),
        })
        .eq("id", eventId);

      if (updateErr) {
        console.warn("Supabase promo update warning:", updateErr);
      }

      try {
        await supabaseAdmin
          .from("promotions")
          .insert({
            event_id: eventId,
            package: pkgKey,
            amount_kes: pkg.price,
            paid: true,
            mpesa_receipt: receipt || `SIM-PROMO-${Date.now()}`,
            starts_at: new Date().toISOString(),
            ends_at: new Date(Date.now() + 7 * 86400000).toISOString(),
          });
      } catch (e) {
        console.warn("Supabase promotion audit log error:", e);
      }
    }

    // 2. Also update global in-memory events if present
    if (globalThis.__pulseMemoryEvents) {
      const ev = globalThis.__pulseMemoryEvents.find((e) => e.id === eventId);
      if (ev) {
        ev.promo = Math.max(ev.promo, pkg.level);
      }
    }

    return NextResponse.json({
      success: true,
      message: `Event successfully upgraded to ${pkg.name}!`,
      promoLevel: pkg.level,
      amount: pkg.price,
    });
  } catch (error) {
    console.error("Promotion error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
