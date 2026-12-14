import { describe, test, expect } from "vitest";
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";
import {
  computeResaleQuote,
  RESALE_BUYER_FEE_PCT,
  RESALE_MAX_PRICE_MULTIPLIER,
  RESALE_SELLER_FEE_PCT,
} from "../src/lib/resale";

describe("Fan-to-Platform Ticket Resale (<= 120%, 5% + 5%) & Ticket Gifting", () => {
  test("computeResaleQuote enforces 120% max asking price and calculates 5% seller + 5% buyer split", () => {
    expect(RESALE_MAX_PRICE_MULTIPLIER).toBe(1.2);
    expect(RESALE_SELLER_FEE_PCT).toBe(5);
    expect(RESALE_BUYER_FEE_PCT).toBe(5);

    const validAtMax = computeResaleQuote(1000, 1200);
    expect(validAtMax.valid).toBe(true);
    expect(validAtMax.maxAllowedKes).toBe(1200);
    expect(validAtMax.sellerFeeKes).toBe(60);
    expect(validAtMax.buyerFeeKes).toBe(60);
    expect(validAtMax.sellerNetKes).toBe(1140);
    expect(validAtMax.buyerTotalKes).toBe(1260);

    const validAtFace = computeResaleQuote(2000, 2000);
    expect(validAtFace.valid).toBe(true);
    expect(validAtFace.sellerNetKes).toBe(1900);
    expect(validAtFace.buyerTotalKes).toBe(2100);

    const overCap = computeResaleQuote(1000, 1201);
    expect(overCap.valid).toBe(false);
    expect(overCap.error).toContain("120%");
    expect(overCap.maxAllowedKes).toBe(1200);

    const zeroOrig = computeResaleQuote(0, 500);
    expect(zeroOrig.valid).toBe(false);
  });

  test("POST /api/resale validates external submissions and rejects >120% asking prices", async () => {
    const { POST } = await import("../src/app/api/resale/route");

    const badReq = new NextRequest("http://localhost:3000/api/resale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ticketSource: "external",
        externalPlatform: "Mookh",
        externalEventTitle: "Blankets & Wine",
        externalTicketRef: "MKH-1122",
        proofUrl: "https://example.com/ticket.pdf",
        originalPriceKes: 3000,
        askingPriceKes: 4000,
        payoutPhone: "0712345678",
      }),
    });
    const badRes = await POST(badReq);
    expect(badRes.status).toBe(400);
    const badJson = await badRes.json();
    expect(badJson.error).toContain("120%");

    const noProofReq = new NextRequest("http://localhost:3000/api/resale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ticketSource: "external",
        externalPlatform: "HustleSasa",
        externalEventTitle: "Sol Fest",
        externalTicketRef: "HS-9911",
        originalPriceKes: 2000,
        askingPriceKes: 2400,
        payoutPhone: "0712345678",
      }),
    });
    const noProofRes = await POST(noProofReq);
    expect(noProofRes.status).toBe(400);
  }, 15_000);

  test("/api/admin/resale enforces admin RBAC", async () => {
    const mod = await import("../src/app/api/admin/resale/route");
    const getRes = await mod.GET();
    const patchRes = await mod.PATCH(
      new NextRequest("http://localhost:3000/api/admin/resale", {
        method: "PATCH",
        body: JSON.stringify({ id: "res-1", action: "approve_buyback" }),
      })
    );
    expect([401, 403]).toContain(getRes.status);
    expect([401, 403]).toContain(patchRes.status);
  });

  test("Home Hero includes Resell Tickets CTA and preserves hero eyebrows, plus gifting & resale UI wired", () => {
    const homeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/PulseExactApp.tsx"),
      "utf8"
    );
    expect(homeSrc).toContain('href="/my-tickets?tab=resale"');
    expect(homeSrc).toContain("Resell Tickets");
    expect(homeSrc).toContain("cms.hero.subtitle");

    const myTicketsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(site)/my-tickets/page.tsx"),
      "utf8"
    );
    expect(myTicketsSrc).toContain("Sell Your Ticket");
    expect(myTicketsSrc).toContain("Other Platform Ticket");
    expect(myTicketsSrc).toContain("Gift a Pass");

    const checkoutSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/events/EventCheckoutClient.tsx"),
      "utf8"
    );
    expect(checkoutSrc).toContain("Send tickets as a gift");
    expect(checkoutSrc).toContain("giftRecipientPhone");

    const passPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(site)/tickets/[code]/page.tsx"),
      "utf8"
    );
    expect(passPageSrc).toContain("Gift or Transfer Pass");
    expect(passPageSrc).toContain("ticket.isGift");
  });
});
