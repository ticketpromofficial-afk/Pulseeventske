import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import {
  isTierOnSale,
  priceCartItems,
  buildTicketEntitlements,
  type EngineTierRecord,
} from "../src/lib/ticket-engine";
import { buildOrderEmailHtml } from "../src/lib/notifications";
import { createOrderAccessToken } from "../src/lib/tickets";

describe("Phases 2-6 Universal Engine, Notifications, PDF & Route Guards", () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    process.env.TICKET_SIGNING_SECRET = "test-signing-secret-32-characters-long";
  });

  afterEach(() => {
    process.env = { ...prevEnv };
    vi.restoreAllMocks();
  });

  test("isTierOnSale enforces sales_start and sales_end windows", () => {
    const now = new Date("2026-06-15T12:00:00Z").getTime();

    expect(
      isTierOnSale(
        {
          sales_start: "2026-06-16T00:00:00Z",
          sales_end: "2026-06-20T00:00:00Z",
        },
        now
      ).onSale
    ).toBe(false);

    expect(
      isTierOnSale(
        {
          sales_start: "2026-06-10T00:00:00Z",
          sales_end: "2026-06-14T23:59:59Z",
        },
        now
      ).onSale
    ).toBe(false);

    expect(
      isTierOnSale(
        {
          sales_start: "2026-06-10T00:00:00Z",
          sales_end: "2026-06-20T00:00:00Z",
        },
        now
      ).onSale
    ).toBe(true);
  });

  test("priceCartItems computes multi-tier carts, group bundle tickets, group % discounts, and 0 KES free passes", () => {
    const tiers = new Map<string, EngineTierRecord>([
      [
        "t-ga",
        {
          id: "t-ga",
          event_id: "ev-1",
          name: "General Admission",
          price_kes: 1000,
          capacity: 100,
          sold: 10,
          reserved: 0,
          tier_type: "general",
          tickets_per_unit: 1,
          min_quantity: 1,
          max_quantity: 20,
          max_scans: 1,
          group_discount_min_qty: 4,
          group_discount_pct: 20,
        },
      ],
      [
        "t-table",
        {
          id: "t-table",
          event_id: "ev-1",
          name: "VIP Table of 5",
          price_kes: 15000,
          capacity: 10,
          sold: 1,
          reserved: 0,
          tier_type: "group",
          tickets_per_unit: 5,
          min_quantity: 1,
          max_quantity: 4,
          max_scans: 3,
          seating_zone: "VIP-Deck",
        },
      ],
      [
        "t-free",
        {
          id: "t-free",
          event_id: "ev-1",
          name: "Free RSVP",
          price_kes: 0,
          capacity: 50,
          sold: 0,
          reserved: 0,
          tier_type: "online",
        },
      ],
    ]);

    const res = priceCartItems(
      [
        { tierId: "t-ga", quantity: 4 }, // 4 * 1000 = 4000, 20% off => 3200 (800 disc)
        {
          tierId: "t-table",
          quantity: 1, // 1 * 15000 = 15000, issues 5 VIP tickets with max_scans=3
          seatLabels: ["VIP-Deck-A1", "VIP-Deck-A2"],
        },
        { tierId: "t-free", quantity: 2 },
      ],
      tiers
    );

    expect(res.valid).toBe(true);
    if (!res.valid) return;

    expect(res.rawSubtotalKes).toBe(19000);
    expect(res.groupDiscountKes).toBe(800);
    expect(res.subtotalAfterGroupKes).toBe(18200);
    expect(res.totalUnits).toBe(7);
    expect(res.totalTickets).toBe(4 + 5 + 2);

    const freeOnly = priceCartItems([{ tierId: "t-free", quantity: 2 }], tiers);
    expect(freeOnly.valid).toBe(true);
    if (freeOnly.valid) {
      expect(freeOnly.subtotalAfterGroupKes).toBe(0);
      expect(freeOnly.totalTickets).toBe(2);
    }

    const tickets = buildTicketEntitlements({
      orderId: "ord-1",
      eventId: "ev-1",
      tierId: "t-ga",
      phone: "254712345678",
      buyerName: "Amina Wanjiku",
      buyerEmail: "amina@example.co.ke",
      pricedItems: res.items,
    });

    expect(tickets).toHaveLength(11);
    const uniqueCodes = new Set(tickets.map((t) => t.code));
    expect(uniqueCodes.size).toBe(11);
    const vipTickets = tickets.filter((t) => t.tier_id === "t-table");
    expect(vipTickets).toHaveLength(5);
    expect(vipTickets[0].max_scans).toBe(3);
    expect(vipTickets[0].seat_label).toBe("VIP-Deck-A1");
    expect(vipTickets[2].seat_label).toBe("VIP-Deck-3");
  });

  test("evaluatePromoCode handles 100% discounts returning 0 KES without treating 0 as error", async () => {
    vi.resetModules();
    vi.doMock("../src/lib/supabase/admin", () => ({
      supabaseAdmin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "p1",
                    code: "COMP100",
                    event_id: "ev-1",
                    discount_type: "percent",
                    discount_value: 100,
                    min_amount_kes: 0,
                    max_uses: 10,
                    used_count: 0,
                    expires_at: null,
                    is_active: true,
                  },
                  error: null,
                }),
              }),
            }),
          }),
        }),
      },
    }));

    const { evaluatePromoCode } = await import("../src/lib/promos");
    const result = await evaluatePromoCode("comp100", "ev-1", 2500);
    expect(result.valid).toBe(true);
    expect(result.discountKes).toBe(2500);
    expect(result.finalSubtotalKes).toBe(0);
    vi.doUnmock("../src/lib/supabase/admin");
  });

  test("buildOrderEmailHtml escapes untrusted text and renders passes & private stream link", () => {
    const html = buildOrderEmailHtml({
      orderId: "ord-123",
      toEmail: "guest@example.com",
      buyerName: '<script>alert("xss")</script>',
      eventTitle: "Nairobi <Live> & Jazz",
      venue: "Carnivore Grounds",
      dateLabel: "Sat 19 Dec 2026",
      receiptNumber: "MP123ABC",
      amountKes: 3000,
      orderUrl: "https://ticketprom.co.ke/orders/ord-123?t=tok",
      streamUrl: "https://stream.example.com/private-room",
      tickets: [
        {
          code: "TKT-AAA111222333",
          tierName: "VIP",
          seatLabel: "Row A-1",
          passUrl: "https://ticketprom.co.ke/tickets/TKT-AAA111222333?t=ptok",
        },
      ],
    });

    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(html).toContain("Nairobi &lt;Live&gt; &amp; Jazz");
    expect(html).toContain("https://stream.example.com/private-room");
    expect(html).toContain("TKT-AAA111222333");
    expect(html).toContain("Row A-1");
  });

  test("downloadTicketPdf builds multi-page A5 PDF and omits PII/payment creds from QR payload", async () => {
    const qrPayloads: string[] = [];
    const saveCalls: string[] = [];
    const addPageCalls: unknown[] = [];

    vi.resetModules();
    vi.doMock("qrcode", () => ({
      default: {
        toDataURL: async (payload: string) => {
          qrPayloads.push(payload);
          return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
        },
      },
    }));
    vi.doMock("jspdf", () => ({
      jsPDF: class MockJsPDF {
        internal = { pageSize: { getWidth: () => 148 } };
        addPage(...args: unknown[]) {
          addPageCalls.push(args);
        }
        setFillColor = vi.fn();
        rect = vi.fn();
        roundedRect = vi.fn();
        setTextColor = vi.fn();
        setFont = vi.fn();
        setFontSize = vi.fn();
        splitTextToSize(text: string) {
          return [text];
        }
        text = vi.fn();
        addImage = vi.fn();
        setDrawColor = vi.fn();
        line = vi.fn();
        save(name: string) {
          saveCalls.push(name);
        }
      },
    }));

    const { downloadTicketPdf } = await import("../src/lib/pdf-ticket");
    await downloadTicketPdf([
      {
        code: "tkt-abc123",
        hash: "hmac-hash-1",
        eventTitle: "Festival Day 1",
        venue: "Uhuru Gardens",
        dateLabel: "19 Dec",
        tierName: "VIP",
        priceLabel: "KES 3,000",
        receiptNumber: "QWE123RTY",
        phoneMasked: "2547***678",
        attendeeName: "Jane Doe",
      },
      {
        code: "tkt-def456",
        hash: "hmac-hash-2",
        eventTitle: "Festival Day 1",
        venue: "Uhuru Gardens",
        dateLabel: "19 Dec",
        tierName: "VIP",
        priceLabel: "KES 3,000",
        receiptNumber: "QWE123RTY",
      },
    ]);

    expect(qrPayloads).toHaveLength(2);
    expect(JSON.parse(qrPayloads[0])).toEqual({
      code: "TKT-ABC123",
      hash: "hmac-hash-1",
    });
    expect(qrPayloads[0]).not.toContain("QWE123RTY");
    expect(qrPayloads[0]).not.toContain("Jane Doe");
    expect(addPageCalls).toHaveLength(1);
    expect(saveCalls[0]).toMatch(/^TicketProm-Passes-/);

    vi.doUnmock("qrcode");
    vi.doUnmock("jspdf");
  });

  test("Protected scanner, organizer, admin analytics & guest order routes reject unauthorized callers", async () => {
    const { GET: getScannerEvents } = await import(
      "../src/app/api/scanner/events/route"
    );
    expect((await getScannerEvents()).status).toBe(401);

    const { POST: postOfflineSync } = await import(
      "../src/app/api/tickets/offline-sync/route"
    );
    const syncReq = new NextRequest("http://localhost/api/tickets/offline-sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventId: "ev-1", scans: [] }),
    });
    expect((await postOfflineSync(syncReq)).status).toBe(401);

    const { POST: postDashPromo } = await import(
      "../src/app/api/dashboard/promos/route"
    );
    const promoReq = new NextRequest("http://localhost/api/dashboard/promos", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventId: "ev-1", code: "TEST" }),
    });
    expect((await postDashPromo(promoReq)).status).toBe(401);

    const { POST: postDashStaff } = await import(
      "../src/app/api/dashboard/staff/route"
    );
    const staffReq = new NextRequest("http://localhost/api/dashboard/staff", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventId: "ev-1", email: "gate@example.com" }),
    });
    expect((await postDashStaff(staffReq)).status).toBe(401);

    const { GET: getAdminAnalytics } = await import(
      "../src/app/api/admin/analytics/route"
    );
    expect([401, 403]).toContain((await getAdminAnalytics()).status);

    const { GET: getOrderHub } = await import(
      "../src/app/api/orders/[id]/route"
    );
    const badOrderReq = new NextRequest("http://localhost/api/orders/ord-1?t=bad");
    const badOrderRes = await getOrderHub(badOrderReq, {
      params: Promise.resolve({ id: "ord-1" }),
    });
    expect(badOrderRes.status).toBe(401);

    // Valid token should pass token gate (and reach DB lookup / 404 or 503 if unconfigured)
    const validTok = createOrderAccessToken("ord-1");
    const validOrderReq = new NextRequest(
      `http://localhost/api/orders/ord-1?token=${validTok}`
    );
    const validOrderRes = await getOrderHub(validOrderReq, {
      params: Promise.resolve({ id: "ord-1" }),
    });
    expect([404, 503]).toContain(validOrderRes.status);
  });

  test("Homepage removes #post listing/signup form, keeps #sponsors & organizer-scoped #promote, and uses TicketProm branding", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const homeSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/PulseExactApp.tsx"),
      "utf8"
    );
    expect(homeSource).not.toContain('id="post"');
    expect(homeSource).not.toContain("handleOrganizerRegister");
    expect(homeSource).not.toContain("handleEventSubmit");
    expect(homeSource).toContain('id="sponsors"');
    expect(homeSource).toContain('id="promote"');
    expect(homeSource).toContain("/api/dashboard");
    expect(homeSource).toContain('/dashboard?action=create');
    expect(homeSource).toContain("new AbortController()");
    expect(homeSource).toContain("ac.abort()");
    expect(homeSource).not.toContain('id="dv"');
    expect(homeSource).not.toContain("#event-");
    expect(homeSource).not.toContain("KES 1,000");
    expect(homeSource).not.toContain("—");
    expect(homeSource).toContain('href="/events/');
  });

  test("POST /api/sponsorships initiates background KES 1,000 M-Pesa charge without exposing fee copy in UI", async () => {
    vi.resetModules();
    vi.doMock("../src/lib/supabase/admin", () => ({
      supabaseAdmin: null,
    }));
    vi.doMock("../src/lib/auth", () => ({
      getAuthContext: async () => null,
      requireRole: async () => ({
        errorResponse: new Response(null, { status: 401 }),
      }),
      logAudit: async () => {},
    }));
    vi.doMock("../src/lib/cms", () => ({
      getSiteCms: async () => ({
        platform: { allowDemoCheckout: true },
      }),
    }));

    const { SPONSORSHIP_FEE_KES } = await import("../src/lib/sponsorships");
    expect(SPONSORSHIP_FEE_KES).toBe(1000);

    const { POST } = await import("../src/app/api/sponsorships/route");

    const badPhoneReq = new NextRequest("http://localhost/api/sponsorships", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "127.0.0.21" },
      body: JSON.stringify({
        eventTitle: "Nairobi Afro Festival",
        category: "Music",
        county: "Nairobi",
        venue: "Carnivore Grounds",
        expectedAttendance: 800,
        targetAmountKes: 500000,
        preferredCategories: ["Beverage & Hospitality"],
        contactName: "Brian Ochieng",
        contactPhone: "12345",
        contactEmail: "brian@example.com",
        pitch: "Stage branding and VIP hospitality rights for 800 guests.",
      }),
    });
    expect((await POST(badPhoneReq)).status).toBe(400);

    const okReq = new NextRequest("http://localhost/api/sponsorships", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "127.0.0.22" },
      body: JSON.stringify({
        eventTitle: "Nairobi Afro Festival",
        category: "Music",
        county: "Nairobi",
        venue: "Carnivore Grounds",
        expectedAttendance: 800,
        targetAmountKes: 500000,
        preferredCategories: ["Beverage & Hospitality"],
        contactName: "Brian Ochieng",
        contactPhone: "0712345678",
        contactEmail: "brian@example.com",
        pitch: "Stage branding and VIP hospitality rights for 800 guests.",
      }),
    });
    const res = await POST(okReq);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.amount).toBe(1000);
    expect(data.checkoutRequestId).toBeTruthy();
    expect(data.application.status).toBe("pending_payment");
    expect(data.application.fee_kes).toBe(1000);

    vi.doUnmock("../src/lib/supabase/admin");
    vi.doUnmock("../src/lib/auth");
    vi.doUnmock("../src/lib/cms");
  });

  test("parsePromoVideoUrl supports YouTube, Vimeo, and MP4 URLs and blocks unsafe schemes", async () => {
    const { parsePromoVideoUrl } = await import("../src/lib/promo-video");
    expect(parsePromoVideoUrl("https://youtu.be/dQw4w9WgXcQ")).toEqual({
      kind: "iframe",
      provider: "youtube",
      embedUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ?rel=0",
    });
    expect(parsePromoVideoUrl("https://vimeo.com/123456789")).toEqual({
      kind: "iframe",
      provider: "vimeo",
      embedUrl: "https://player.vimeo.com/video/123456789",
    });
    expect(parsePromoVideoUrl("https://cdn.ticketprom.co.ke/teaser.mp4")).toEqual({
      kind: "video",
      srcUrl: "https://cdn.ticketprom.co.ke/teaser.mp4",
    });
    expect(parsePromoVideoUrl("javascript:alert(1)")).toBeNull();
  });

  test("GET /api/orders/expire enforces CRON_SECRET for Vercel Cron and resolves Vercel M-Pesa callback", async () => {
    vi.resetModules();
    const prevCron = process.env.CRON_SECRET;
    const prevProd = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    const prevBase = process.env.NEXT_PUBLIC_BASE_URL;
    process.env.CRON_SECRET = "test-cron-secret-xyz";
    delete process.env.NEXT_PUBLIC_BASE_URL;
    process.env.VERCEL_PROJECT_PRODUCTION_URL = "ticketprom.vercel.app";

    vi.doMock("../src/lib/supabase/admin", () => ({
      supabaseAdmin: null,
    }));
    vi.doMock("../src/lib/auth", () => ({
      requireRole: async () => ({
        errorResponse: new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
        }),
      }),
      logAudit: async () => {},
    }));

    const { resolveMpesaCallbackUrl } = await import("../src/lib/mpesa");
    expect(resolveMpesaCallbackUrl("http://localhost:3000")).toContain(
      "https://ticketprom.vercel.app/api/mpesa/callback"
    );

    const { GET } = await import("../src/app/api/orders/expire/route");
    const unauthReq = new NextRequest("http://localhost/api/orders/expire");
    expect((await GET(unauthReq)).status).toBe(401);

    const authReq = new NextRequest("http://localhost/api/orders/expire", {
      headers: { authorization: "Bearer test-cron-secret-xyz" },
    });
    const okRes = await GET(authReq);
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.success).toBe(true);

    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
    if (prevProd === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
    else process.env.VERCEL_PROJECT_PRODUCTION_URL = prevProd;
    if (prevBase === undefined) delete process.env.NEXT_PUBLIC_BASE_URL;
    else process.env.NEXT_PUBLIC_BASE_URL = prevBase;
    vi.doUnmock("../src/lib/supabase/admin");
    vi.doUnmock("../src/lib/auth");
  });

  test("SEO sitemap & robots expose public event routes and block private portals", async () => {
    vi.resetModules();
    vi.doMock("../src/lib/supabase/admin", () => ({
      supabaseAdmin: null,
    }));

    const { default: sitemap } = await import("../src/app/sitemap");
    const { default: robots } = await import("../src/app/robots");

    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/events"))).toBe(true);
    expect(urls.some((u) => u.endsWith("/about"))).toBe(true);
    expect(urls.some((u) => u.includes("/events/"))).toBe(true);

    const rb = robots();
    const rule = Array.isArray(rb.rules) ? rb.rules[0] : rb.rules;
    expect(rule.disallow).toContain("/api/");
    expect(rule.disallow).toContain("/admin");
    expect(rule.disallow).toContain("/dashboard");
    expect(rb.sitemap).toMatch(/\/sitemap\.xml$/);

    vi.doUnmock("../src/lib/supabase/admin");
  });

  test("Admin access key validates Tickopromio@2030, gates /api/admin/register, and homepage copy avoids technical plumbing jargon", async () => {
    vi.resetModules();
    const prevKey = process.env.ADMIN_ACCESS_KEY;
    process.env.ADMIN_ACCESS_KEY = "Tickopromio@2030";

    const { verifyAdminKey } = await import("../src/lib/admin-gate");
    expect(verifyAdminKey("Tickopromio@2030")).toBe(true);
    expect(verifyAdminKey("wrong-key-2030")).toBe(false);

    vi.doMock("../src/lib/supabase/admin", () => ({
      supabaseAdmin: null,
    }));
    vi.doMock("../src/lib/auth", () => ({
      logAudit: async () => {},
      requireRole: async () => ({
        errorResponse: new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
      }),
    }));

    const { POST: postAdminRegister } = await import("../src/app/api/admin/register/route");
    const badRegReq = new NextRequest("http://localhost/api/admin/register", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "127.0.0.55" },
      body: JSON.stringify({
        fullName: "Admin User",
        email: "admin@ticketprom.co.ke",
        password: "StrongPassword123!",
        accessKey: "wrong-access-key",
      }),
    });
    expect((await postAdminRegister(badRegReq)).status).toBe(403);

    const { DEFAULT_CMS } = await import("../src/lib/cms");
    expect(DEFAULT_CMS.about.contactEmail).toBe("hello@ticketprom.co.ke");
    expect(DEFAULT_CMS.footer.brandName).toBe("TicketProm");
    expect(DEFAULT_CMS.hero.headlineHighlight).toBe("unforgettable experiences");
    expect(DEFAULT_CMS.hero.headlineHighlight.toLowerCase()).not.toContain("night");
    expect(DEFAULT_CMS.footer.copyright).toBe("© 2026 TicketProm. All rights reserved.");

    const fs = await import("fs");
    const path = await import("path");
    const homeSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/PulseExactApp.tsx"),
      "utf8"
    );
    expect(homeSource).not.toContain("Pay with M-Pesa");
    expect(homeSource).not.toContain("charged via M-Pesa STK Push");
    expect(homeSource).toContain("Submit Pitch");
    expect(homeSource).toContain("Promote and boost your event");
    expect(homeSource).toContain("Promote Now");
    expect(homeSource).not.toContain("Sign in with your organizer account");
    expect(homeSource).not.toContain("Organizer Sign In / Sign Up");
    expect(homeSource).toContain("pulse-nav-list-cta");
    expect(homeSource).toContain("pulse-nav-mobile-toggle");

    const eventPageSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(site)/events/[id]/page.tsx"),
      "utf8"
    );
    expect(eventPageSource).toContain("View Venue");
    expect(eventPageSource).toContain("Prom Video");
    expect(eventPageSource).toContain('category="Conference"');
    expect(eventPageSource).toContain("PromoVideoModalButton");
    expect(eventPageSource).not.toContain("{promoVideo &&");
    expect(eventPageSource.lastIndexOf("<PromoVideoModalButton")).toBeGreaterThan(
      eventPageSource.lastIndexOf("View Venue")
    );
    expect(eventPageSource).not.toContain("Add Promo Video");
    expect(eventPageSource).not.toContain("Manage in Organizer Hub");
    expect(eventPageSource).not.toContain("(Map)");
    expect(eventPageSource).not.toContain("Lite mode");

    const loginSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(site)/login/page.tsx"),
      "utf8"
    );
    expect(loginSource).toContain("PasswordInput");
    expect(loginSource).not.toContain("Wanjiku Kamau");
    expect(loginSource).not.toContain("organizer@ticketprom.co.ke");

    const checkoutSource = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/events/EventCheckoutClient.tsx"),
      "utf8"
    );
    expect(checkoutSource).toContain("Processing — please check your phone to authorize");
    expect(checkoutSource).toContain("We apologize, we were unable to process your payment. Try again.");
    expect(checkoutSource).not.toContain("Faith Wanjiru");

    const { mapDbEvent } = await import("../src/lib/events-data");
    const mappedWithBg = mapDbEvent({
      id: "ev-bg-1",
      slug: "ev-bg-1",
      title: "Event With Bg",
      category: "Music",
      venue: "KICC",
      starts_at: "2026-12-20T18:00:00+03:00",
      event_config: {
        backgroundVideoUrl: "https://cdn.ticketprom.co.ke/bg.mp4",
      },
    });
    expect(mappedWithBg.backgroundVideoUrl).toBe("https://cdn.ticketprom.co.ke/bg.mp4");

    const mappedUnsafeBg = mapDbEvent({
      id: "ev-bg-2",
      slug: "ev-bg-2",
      title: "Unsafe Bg",
      category: "Music",
      venue: "KICC",
      starts_at: "2026-12-20T18:00:00+03:00",
      event_config: {
        backgroundVideoUrl: "javascript:alert(1)",
      },
    });
    expect(mappedUnsafeBg.backgroundVideoUrl).toBeNull();

    if (prevKey === undefined) delete process.env.ADMIN_ACCESS_KEY;
    else process.env.ADMIN_ACCESS_KEY = prevKey;
    vi.doUnmock("../src/lib/supabase/admin");
    vi.doUnmock("../src/lib/auth");
  });

  test("DELETE /api/admin/events/[id] grants Admin unconditional control and scopes Organizers to own zero-sold events", async () => {
    vi.resetModules();

    let currentRole: "admin" | "organizer" = "organizer";
    let currentUserId = "org-1";
    let mockEventRow: {
      id: string;
      organizer_id: string;
      ticket_tiers: Array<{ sold: number }>;
    } | null = {
      id: "ev-owned",
      organizer_id: "org-2",
      ticket_tiers: [{ sold: 0 }],
    };

    vi.doMock("../src/lib/auth", () => ({
      requireRole: async () => ({
        auth: {
          user: { id: currentUserId, email: "user@ticketprom.co.ke" },
          profile: { role: currentRole, is_active: true },
        },
      }),
      logAudit: async () => {},
    }));

    vi.doMock("../src/lib/supabase/admin", () => ({
      supabaseAdmin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: mockEventRow, error: null }),
            }),
          }),
          delete: () => ({
            eq: async () => ({ error: null }),
          }),
        }),
      },
    }));

    const { DELETE } = await import("../src/app/api/admin/events/[id]/route");

    // 1. Organizer cannot delete another organizer's event
    const req1 = new NextRequest("http://localhost/api/admin/events/ev-owned", {
      method: "DELETE",
    });
    expect(
      (await DELETE(req1, { params: Promise.resolve({ id: "ev-owned" }) })).status
    ).toBe(403);

    // 2. Organizer cannot delete own event with sold tickets
    mockEventRow = {
      id: "ev-owned",
      organizer_id: "org-1",
      ticket_tiers: [{ sold: 5 }],
    };
    expect(
      (await DELETE(req1, { params: Promise.resolve({ id: "ev-owned" }) })).status
    ).toBe(409);

    // 3. Organizer CAN delete own event with zero sold tickets
    mockEventRow = {
      id: "ev-owned",
      organizer_id: "org-1",
      ticket_tiers: [{ sold: 0 }],
    };
    expect(
      (await DELETE(req1, { params: Promise.resolve({ id: "ev-owned" }) })).status
    ).toBe(200);

    // 4. Admin CAN delete any event unconditionally (even with sold tickets & different organizer)
    currentRole = "admin";
    currentUserId = "admin-1";
    mockEventRow = {
      id: "ev-owned",
      organizer_id: "org-2",
      ticket_tiers: [{ sold: 25 }],
    };
    expect(
      (await DELETE(req1, { params: Promise.resolve({ id: "ev-owned" }) })).status
    ).toBe(200);

    vi.doUnmock("../src/lib/supabase/admin");
    vi.doUnmock("../src/lib/auth");
  });
});
