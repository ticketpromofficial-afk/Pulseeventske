import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { evaluatePromoCode } from "@/lib/promos";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { getSiteCms } from "@/lib/cms";
import {
  computeCheckoutTotals,
  priceCartItems,
  type EngineTierRecord,
  type RequestedCartItem,
} from "@/lib/ticket-engine";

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
    const { code, eventId, tierId, quantity = 1, items: rawItems } = await req.json();
    if (!code) {
      return NextResponse.json({ error: "Promo code is required" }, { status: 400 });
    }

    const requestedItems: RequestedCartItem[] =
      Array.isArray(rawItems) && rawItems.length > 0
        ? rawItems.map((it: { tierId?: string; quantity?: number }) => ({
            tierId: String(it.tierId || ""),
            quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
          }))
        : tierId
        ? [{ tierId: String(tierId), quantity: Math.max(1, Math.round(Number(quantity) || 1)) }]
        : [];

    let subtotalAfterGroup = 0;
    let feeMode: string | null = "pass_to_buyer";

    if (supabaseAdmin && requestedItems.length > 0) {
      const tierIds = Array.from(new Set(requestedItems.map((i) => i.tierId).filter(Boolean)));
      if (tierIds.length > 0) {
        let { data: tiers, error: tierErr } = await supabaseAdmin
          .from("ticket_tiers")
          .select(
            "id, event_id, name, price_kes, capacity, sold, reserved, sales_start, sales_end, tier_type, tickets_per_unit, min_quantity, max_quantity, max_scans, valid_days, seating_zone, group_discount_min_qty, group_discount_pct, events(fee_mode)"
          )
          .in("id", tierIds);

        if (tierErr && /column|does not exist/i.test(tierErr.message || "")) {
          const legacyRes = await supabaseAdmin
            .from("ticket_tiers")
            .select(
              "id, event_id, name, price_kes, capacity, sold, reserved, sales_start, sales_end, tier_type, tickets_per_unit, min_quantity, max_quantity, max_scans, valid_days, seating_zone, group_discount_min_qty, group_discount_pct"
            )
            .in("id", tierIds);
          tiers = legacyRes.data as typeof tiers;
        }

        if (tiers && tiers.length > 0) {
          const tierMap = new Map<string, EngineTierRecord>();
          for (const t of tiers) {
            tierMap.set(t.id, t as unknown as EngineTierRecord);
            const evObj = (Array.isArray((t as { events?: unknown }).events)
              ? ((t as { events?: unknown[] }).events || [])[0]
              : (t as { events?: unknown }).events) as { fee_mode?: string } | null;
            if (evObj?.fee_mode) feeMode = evObj.fee_mode;
          }
          const priced = priceCartItems(requestedItems, tierMap);
          if (priced.valid) {
            subtotalAfterGroup = priced.subtotalAfterGroupKes;
          }
        }
      }
    }

    const result = await evaluatePromoCode(code, eventId, subtotalAfterGroup);
    if (!result.valid) {
      return NextResponse.json({ valid: false, error: result.reason }, { status: 400 });
    }

    const cms = await getSiteCms().catch(() => null);
    const totals = computeCheckoutTotals({
      subtotalAfterGroupKes: subtotalAfterGroup,
      promoDiscountKes: result.discountKes,
      serviceFeePct: Number(cms?.platform?.serviceFeePct ?? 5),
      feeMode,
    });

    return NextResponse.json({
      valid: true,
      code: result.code,
      discountKes: result.discountKes,
      finalSubtotalKes: result.finalSubtotalKes,
      serviceFeeKes: totals.serviceFeeKes,
      buyerTotalKes: totals.buyerTotalKes,
    });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
