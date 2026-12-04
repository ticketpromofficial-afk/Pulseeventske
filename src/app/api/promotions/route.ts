import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSiteCms } from "@/lib/cms";
import { requireRole, logAudit } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const cms = await getSiteCms();
  return NextResponse.json({
    success: true,
    packages: cms.promo_packages.filter((p) => p.active),
  });
}

/**
 * Admin-only manual promotion grant/override.
 * Public organizers use POST /api/promotions/checkout (verified via M-Pesa callback).
 */
export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  try {
    const body = await req.json();
    const { packageId, eventId, receipt, durationDays } = body;

    if (!packageId || !eventId) {
      return NextResponse.json(
        { error: "packageId and eventId are required" },
        { status: 400 }
      );
    }

    const cms = await getSiteCms();
    const pkgKey = String(packageId).toLowerCase();
    const pkg = cms.promo_packages.find((p) => p.id === pkgKey);
    if (!pkg) {
      return NextResponse.json(
        { error: "Invalid package. Choose boost, spotlight, or takeover." },
        { status: 400 }
      );
    }

    const days = Number(durationDays) || pkg.duration_days || 7;
    const endsAt = new Date(Date.now() + days * 86400000).toISOString();

    if (supabaseAdmin) {
      const { error: updateErr } = await supabaseAdmin
        .from("events")
        .update({
          promo_level: pkg.level,
          promo_until: endsAt,
        })
        .eq("id", eventId);

      if (updateErr) {
        return NextResponse.json(
          { error: updateErr.message },
          { status: 500 }
        );
      }

      await supabaseAdmin.from("promotions").insert({
        event_id: eventId,
        package: pkgKey,
        amount_kes: pkg.price_kes,
        paid: true,
        status: "active",
        mpesa_receipt: receipt || `ADMIN-GRANT-${Date.now()}`,
        starts_at: new Date().toISOString(),
        ends_at: endsAt,
      });
    }

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "promotion.admin_granted",
      entityType: "event",
      entityId: String(eventId),
      metadata: { package: pkgKey, days, level: pkg.level },
      req,
    });

    return NextResponse.json({
      success: true,
      message: `Event upgraded to ${pkg.name} for ${days} days.`,
      promoLevel: pkg.level,
      endsAt,
    });
  } catch (error) {
    console.error("Admin promotion error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
