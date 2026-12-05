import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  computeCheckoutTotals,
  computeTierUrgency,
  getGroupDiscountNudge,
  priceCartItems,
  type EngineTierRecord,
} from "@/lib/ticket-engine";
import { sendWaitlistAlertSMS } from "@/lib/notifications";

describe("Conversion & Pricing Engine", () => {
  it("computes pass_to_buyer service fees accurately without rounding surprises", () => {
    const res = computeCheckoutTotals({
      subtotalAfterGroupKes: 3000,
      promoDiscountKes: 500,
      serviceFeePct: 5,
      feeMode: "pass_to_buyer",
    });

    expect(res.discountedSubtotalKes).toBe(2500);
    expect(res.serviceFeeKes).toBe(125);
    expect(res.buyerTotalKes).toBe(2625);
    expect(res.organizerEstimatedFeeKes).toBe(125);
    expect(res.feeMode).toBe("pass_to_buyer");
  });

  it("computes absorb fee mode with 0 buyer fee while tracking organizer fee", () => {
    const res = computeCheckoutTotals({
      subtotalAfterGroupKes: 4000,
      promoDiscountKes: 0,
      serviceFeePct: 5,
      feeMode: "absorb",
    });

    expect(res.discountedSubtotalKes).toBe(4000);
    expect(res.serviceFeeKes).toBe(0);
    expect(res.buyerTotalKes).toBe(4000);
    expect(res.organizerEstimatedFeeKes).toBe(200);
    expect(res.feeMode).toBe("absorb");
  });

  it("charges 0 fee on 100%-discounted or free orders", () => {
    const res = computeCheckoutTotals({
      subtotalAfterGroupKes: 1500,
      promoDiscountKes: 2000,
      serviceFeePct: 5,
      feeMode: "pass_to_buyer",
    });

    expect(res.discountedSubtotalKes).toBe(0);
    expect(res.serviceFeeKes).toBe(0);
    expect(res.buyerTotalKes).toBe(0);
  });

  it("generates group discount upsell nudge when buyer is below threshold", () => {
    const nudge = getGroupDiscountNudge({
      unitPriceKes: 1500,
      currentQty: 3,
      groupDiscountMinQty: 4,
      groupDiscountPct: 15,
      availableStock: 20,
    });

    expect(nudge).toEqual({
      minQty: 4,
      discountPct: 15,
      remainingToUnlock: 1,
      estimatedSavingsKes: 900,
    });

    // Already unlocked -> null
    expect(
      getGroupDiscountNudge({
        unitPriceKes: 1500,
        currentQty: 4,
        groupDiscountMinQty: 4,
        groupDiscountPct: 15,
        availableStock: 20,
      })
    ).toBeNull();

    // Insufficient stock to reach minQty -> null
    expect(
      getGroupDiscountNudge({
        unitPriceKes: 1500,
        currentQty: 2,
        groupDiscountMinQty: 4,
        groupDiscountPct: 15,
        availableStock: 3,
      })
    ).toBeNull();
  });

  it("prices multi-tier carts accurately with group discounts", () => {
    const tierMap = new Map<string, EngineTierRecord>([
      [
        "t1",
        {
          id: "t1",
          event_id: "e1",
          name: "Regular",
          price_kes: 1000,
          capacity: 100,
          sold: 20,
          reserved: 0,
          group_discount_min_qty: 4,
          group_discount_pct: 10,
        },
      ],
      [
        "t2",
        {
          id: "t2",
          event_id: "e1",
          name: "VIP",
          price_kes: 3000,
          capacity: 30,
          sold: 5,
          reserved: 0,
        },
      ],
    ]);

    const res = priceCartItems(
      [
        { tierId: "t1", quantity: 4 },
        { tierId: "t2", quantity: 1 },
      ],
      tierMap
    );

    expect(res.valid).toBe(true);
    if (res.valid) {
      expect(res.rawSubtotalKes).toBe(7000);
      expect(res.groupDiscountKes).toBe(400);
      expect(res.subtotalAfterGroupKes).toBe(6600);
      expect(res.totalUnits).toBe(5);
      expect(res.totalTickets).toBe(5);
    }
  });

  it("computes scarcity & urgency flags accurately", () => {
    const low = computeTierUrgency({ remaining: 8, capacity: 100, sold: 92 });
    expect(low.soldPct).toBe(92);
    expect(low.isLowStock).toBe(true);
    expect(low.isFillingFast).toBe(true);
    expect(low.isSoldOut).toBe(false);

    const out = computeTierUrgency({ remaining: 0, capacity: 50, sold: 50 });
    expect(out.isSoldOut).toBe(true);
    expect(out.isLowStock).toBe(false);
  });

  it("dispatches simulated waitlist SMS alert cleanly", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const res = await sendWaitlistAlertSMS({
      phone: "254712345678",
      eventTitle: "Nairobi Live Music Festival",
      tierName: "VIP Front Row",
      bookingUrl: "https://ticketprom.co.ke/events/nairobi-live",
      availableCount: 3,
    });
    expect(res.success).toBe(true);
    expect(res.channel).toBe("sms");
    expect(res.simulated).toBe(true);
    expect(logSpy).toHaveBeenCalled();
    logSpy.mockRestore();
  });

  it("protects manual waitlist notify endpoint from unauthenticated callers", async () => {
    const { POST } = await import("@/app/api/dashboard/waitlist-notify/route");
    const req = new NextRequest("http://localhost:3000/api/dashboard/waitlist-notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId: "e1" }),
    });
    const res = await POST(req);
    expect([401, 403]).toContain(res.status);
  });
});
