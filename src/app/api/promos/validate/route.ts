import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { evaluatePromoCode } from "@/lib/promos";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`promo_val:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many attempts. Try again in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const { code, eventId, tierId, quantity = 1 } = await req.json();
    if (!code) {
      return NextResponse.json({ error: "Promo code is required" }, { status: 400 });
    }

    let subtotal = 0;
    if (supabaseAdmin && tierId) {
      const { data: tier } = await supabaseAdmin
        .from("ticket_tiers")
        .select("price_kes")
        .eq("id", tierId)
        .maybeSingle();
      if (tier) {
        subtotal = Number(tier.price_kes) * Math.max(1, Math.min(10, Number(quantity) || 1));
      }
    }

    const result = await evaluatePromoCode(code, eventId, subtotal);
    if (!result.valid) {
      return NextResponse.json({ valid: false, error: result.reason }, { status: 400 });
    }

    return NextResponse.json({
      valid: true,
      code: result.code,
      discountKes: result.discountKes,
      finalSubtotalKes: result.finalSubtotalKes,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
