import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";

const sendEmailSpy = vi.fn().mockResolvedValue({
  data: { id: "re_test_123" },
  error: null,
});

const smtpSendMailSpy = vi.fn().mockResolvedValue({
  messageId: "<smtp-fallback-1@ticketprom.co.ke>",
});

vi.mock("resend", () => ({
  Resend: class MockResend {
    emails = {
      send: sendEmailSpy,
    };
  },
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: smtpSendMailSpy,
    }),
  },
}));

describe("Email Confirmations & AI Platform Capabilities", () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
    sendEmailSpy.mockClear();
    sendEmailSpy.mockResolvedValue({
      data: { id: "re_test_123" },
      error: null,
    });
    smtpSendMailSpy.mockClear();
    smtpSendMailSpy.mockResolvedValue({
      messageId: "<smtp-fallback-1@ticketprom.co.ke>",
    });
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.RESEND_FROM_EMAIL;
    process.env.TICKET_SIGNING_SECRET = "test-signing-secret-32-characters-long";
    process.env.RESEND_API_KEY = "re_test_dummy_key_123";
    process.env.EMAIL_FROM = "TicketProm <tickets@ticketprom.co.ke>";
    process.env.ADMIN_EMAIL = "ops@ticketprom.co.ke";
  });

  afterEach(() => {
    process.env = { ...prevEnv };
    vi.restoreAllMocks();
  });

  test("sendOrderConfirmationEmail sends via Resend with inline QR PNG attachment", async () => {
    const { sendOrderConfirmationEmail } = await import("../src/lib/notifications");
    const res = await sendOrderConfirmationEmail({
      orderId: "ord_email_1",
      toEmail: "fan@example.com",
      buyerName: "Amina",
      eventTitle: "Nairobi Afro Jazz",
      venue: "Carnivore Grounds",
      dateLabel: "Sat, Dec 12 • 6:00 PM",
      receiptNumber: "QWE123ABC9",
      amountKes: 2500,
      orderUrl: "https://ticketprom.co.ke/orders/ord_email_1?token=abc",
      tickets: [
        {
          code: "TKT-EMAIL001",
          tierName: "VIP Pass",
          passUrl: "https://ticketprom.co.ke/tickets/TKT-EMAIL001?t=xyz",
        },
      ],
    });

    expect(res.success).toBe(true);
    expect(res.simulated).toBe(false);
    expect(res.messageId).toBe("re_test_123");
    expect(sendEmailSpy).toHaveBeenCalledTimes(1);

    const callArg = sendEmailSpy.mock.calls[0][0];
    expect(callArg.from).toBe("TicketProm <tickets@ticketprom.co.ke>");
    expect(callArg.to).toBe("fan@example.com");
    expect(callArg.replyTo).toBe("ops@ticketprom.co.ke");
    expect(callArg.html).toContain("cid:qr-pass-0");
    expect(callArg.attachments).toHaveLength(1);
    expect(callArg.attachments[0].contentId).toBe("qr-pass-0");
    expect(callArg.attachments[0].filename).toBe("TKT-EMAIL001.png");
  });

  test("supports the documented RESEND_FROM_EMAIL sender setting", async () => {
    delete process.env.EMAIL_FROM;
    process.env.RESEND_FROM_EMAIL = "TicketProm <mail@ticketprom.co.ke>";
    const { getEmailConfigDiagnostics, sendTransactionalEmail } = await import(
      "../src/lib/notifications"
    );

    expect(getEmailConfigDiagnostics().fromEmail).toBe(
      "TicketProm <mail@ticketprom.co.ke>"
    );

    await sendTransactionalEmail({
      to: "buyer@example.com",
      subject: "Sender configuration test",
      html: "<p>Test</p>",
    });

    expect(sendEmailSpy).toHaveBeenCalledWith(
      expect.objectContaining({ from: "TicketProm <mail@ticketprom.co.ke>" })
    );
  });

  test("strips literal wrapping quotes from the configured Resend sender", async () => {
    process.env.EMAIL_FROM = '"TicketProm <support@ticketprom.co.ke>"';
    const { getEmailConfigDiagnostics, sendTransactionalEmail } = await import(
      "../src/lib/notifications"
    );

    expect(getEmailConfigDiagnostics().fromEmail).toBe(
      "TicketProm <support@ticketprom.co.ke>"
    );

    await sendTransactionalEmail({
      to: "buyer@example.com",
      subject: "Sender configuration test",
      html: "<p>Test</p>",
    });

    expect(sendEmailSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "TicketProm <support@ticketprom.co.ke>",
      })
    );
  });

  test("organizer welcome, event status, recovery & sponsorship emails dispatch cleanly via Resend", async () => {
    const {
      sendOrganizerWelcomeEmail,
      sendEventStatusEmail,
      sendAbandonedRecoveryEmail,
      sendSponsorshipConfirmationEmail,
    } = await import("../src/lib/notifications");

    const r1 = await sendOrganizerWelcomeEmail({
      toEmail: "org@example.com",
      name: "Brian",
      organizationName: "Nairobi Nights",
      dashboardUrl: "https://ticketprom.co.ke/dashboard",
      loginUrl: "https://ticketprom.co.ke/login",
    });
    const r2 = await sendEventStatusEmail({
      toEmail: "org@example.com",
      organizerName: "Brian",
      eventTitle: "Westlands Sunset",
      status: "published",
      eventUrl: "https://ticketprom.co.ke/events/westlands-sunset",
      dashboardUrl: "https://ticketprom.co.ke/dashboard",
    });
    const r3 = await sendAbandonedRecoveryEmail({
      toEmail: "buyer@example.com",
      buyerName: "Grace",
      eventTitle: "Mombasa Beach Rave",
      amountKes: 1500,
      checkoutUrl: "https://ticketprom.co.ke/events/mombasa-rave",
    });
    const r4 = await sendSponsorshipConfirmationEmail({
      toEmail: "brand@example.com",
      companyName: "Safari Cola",
      contactName: "Daniel",
      packageTier: "Beverage & Hospitality",
      eventTitle: "Sol Fest",
      amountKes: 1000,
      status: "paid",
      receiptNumber: "SP991122KE",
    });

    expect([r1, r2, r3, r4].every((r) => r.success && !r.simulated)).toBe(true);
    expect(sendEmailSpy).toHaveBeenCalledTimes(4);
    expect(sendEmailSpy.mock.calls[0][0].subject).toContain("Nairobi Nights");
    expect(sendEmailSpy.mock.calls[1][0].subject).toContain("Approved & Live");
    expect(sendEmailSpy.mock.calls[2][0].subject).toContain("Mombasa Beach Rave");
    expect(sendEmailSpy.mock.calls[3][0].subject).toContain("SP991122KE");
  });

  test("POST /api/orders/[id]/resend-email rejects unauthenticated requests without token", async () => {
    const mod = await import("../src/app/api/orders/[id]/resend-email/route");
    const req = new NextRequest("http://localhost:3000/api/orders/ord_1/resend-email", {
      method: "POST",
      body: JSON.stringify({ email: "buyer@example.com" }),
    });
    const res = await mod.POST(req, { params: Promise.resolve({ id: "ord_1" }) });
    expect(res.status).toBe(401);
  });

  test("POST /api/admin/email-test rejects unauthenticated callers", async () => {
    const mod = await import("../src/app/api/admin/email-test/route");
    const req = new NextRequest("http://localhost:3000/api/admin/email-test", {
      method: "POST",
      body: JSON.stringify({}),
    });
    const res = await mod.POST(req);
    expect([401, 403]).toContain(res.status);
  });

  test("discoverEventsWithAI ranks Kenyan events by city, price cap & intent (builtin + Gemini)", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const { discoverEventsWithAI } = await import("../src/lib/ai");

    const upcomingFri = new Date();
    const daysToFri = (5 - upcomingFri.getDay() + 7) % 7 || 7;
    upcomingFri.setDate(upcomingFri.getDate() + daysToFri);
    upcomingFri.setHours(20, 0, 0, 0);
    const upcomingSat = new Date(upcomingFri.getTime() + 24 * 60 * 60 * 1000);

    const catalog = [
      {
        id: "ev_nrb",
        title: "Westlands Rooftop Afrobeats",
        category: "Nightlife",
        description: "Late night DJ set in Westlands Nairobi",
        venue: "K1 Klubhouse, Westlands",
        county: "Nairobi",
        starts_at: upcomingFri.toISOString(),
        min_price_kes: 1500,
        remaining_tickets: 45,
        featured: true,
      },
      {
        id: "ev_mbs",
        title: "Diani Yoga Retreat",
        category: "Sports",
        description: "Morning coastal wellness",
        venue: "Diani Reef",
        county: "Kwale",
        starts_at: upcomingSat.toISOString(),
        min_price_kes: 4500,
        remaining_tickets: 20,
      },
      {
        id: "ev_free",
        title: "Nairobi Tech Founders Meetup",
        category: "Conference",
        description: "Free networking for builders in Kilimani",
        venue: "iHub Kilimani",
        county: "Nairobi",
        starts_at: upcomingSat.toISOString(),
        min_price_kes: 0,
        remaining_tickets: 80,
      },
    ];

    const res1 = await discoverEventsWithAI(
      "westlands party under 2000 this weekend",
      catalog
    );
    expect(res1.provider).toBe("builtin");
    expect(res1.matches[0]?.eventId).toBe("ev_nrb");
    expect(res1.extractedFilters.county).toBe("Nairobi");
    expect(res1.extractedFilters.maxPriceKes).toBe(2000);

    const res2 = await discoverEventsWithAI("free tech meetup nairobi", catalog);
    expect(res2.matches[0]?.eventId).toBe("ev_free");
    expect(res2.extractedFilters.freeOnly).toBe(true);

    // Test optional Gemini path cleanly with mocked fetch
    process.env.GEMINI_API_KEY = "AIzaTestKey123";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      summary: "Top coastal wellness pick in Kwale.",
                      extractedFilters: { county: "Kwale" },
                      matches: [
                        {
                          eventId: "ev_mbs",
                          score: 96,
                          reason: "Diani beachfront wellness",
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      })
    );

    const resGemini = await discoverEventsWithAI("beach wellness", catalog);
    expect(resGemini.provider).toBe("gemini");
    expect(resGemini.matches[0]?.eventId).toBe("ev_mbs");
  });

  test("generateEventDraftWithAI builds conversion copy, FAQs, gate notes & KES tiers", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const { generateEventDraftWithAI } = await import("../src/lib/ai");

    const draft = await generateEventDraftWithAI({
      title: "Nairobi AI & Fintech Summit",
      category: "Conference",
      county: "Nairobi",
      venue: "Sarit Expo Centre",
      eventFormat: "hybrid",
      priceHintKes: 2500,
    });

    expect(draft.description).toContain("Nairobi AI & Fintech Summit");
    expect(draft.description).toContain("M-Pesa");
    expect(draft.highlights.length).toBeGreaterThanOrEqual(3);
    expect(draft.faqs.length).toBeGreaterThanOrEqual(2);
    expect(draft.suggestedTiers.length).toBeGreaterThanOrEqual(2);
    expect(draft.suggestedTiers[0].price_kes).toBeGreaterThan(0);
    expect(draft.promoCaption).toContain("TicketProm");
  });

  test("generateAdminInsightsWithAI highlights risks & audits pending submissions", async () => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const { generateAdminInsightsWithAI } = await import("../src/lib/ai");

    const insights = await generateAdminInsightsWithAI({
      stats: {
        totalRevenue: 450000,
        ticketsSold: 210,
        publishedEvents: 4,
        pendingEvents: 1,
        paidOrders: 3,
        pendingOrders: 2,
        failedOrders: 4,
        expiredOrders: 6,
      },
      pendingSubmissions: [
        {
          id: "sub_1",
          title: "No Capacity Draft",
          venue: "",
          county: "",
          minPriceKes: 80000,
          totalCapacity: 0,
        },
      ],
      activeEvents: [
        { id: "ev_1", title: "Sol Fest", sold: 5, capacity: 200, revenueKes: 10000 },
      ],
      readiness: {
        emailConfigured: true,
        smsConfigured: false,
        cronSecretConfigured: false,
      },
    });

    expect(insights.healthScore).toBeLessThan(85);
    expect(insights.risks.some((r) => r.severity === "high")).toBe(true);
    expect(insights.submissionFlags[0]?.status).toBe("needs_review");
    expect(insights.submissionFlags[0]?.notes.length).toBeGreaterThanOrEqual(2);
    expect(insights.recommendedActions.length).toBeGreaterThan(0);
  });

  test("AI admin & copilot API routes enforce RBAC", async () => {
    const copilotMod = await import("../src/app/api/ai/event-copilot/route");
    const insightsMod = await import("../src/app/api/ai/admin-insights/route");
    const aiTestMod = await import("../src/app/api/admin/ai-test/route");

    const req1 = new NextRequest("http://localhost:3000/api/ai/event-copilot", {
      method: "POST",
      body: JSON.stringify({ title: "Test Event" }),
    });
    const req2 = new NextRequest("http://localhost:3000/api/ai/admin-insights", {
      method: "POST",
      body: JSON.stringify({}),
    });
    const req3 = new NextRequest("http://localhost:3000/api/admin/ai-test", {
      method: "POST",
    });

    const res1 = await copilotMod.POST(req1);
    const res2 = await insightsMod.POST(req2);
    const res3 = await aiTestMod.POST(req3);

    expect([401, 403]).toContain(res1.status);
    expect([401, 403]).toContain(res2.status);
    expect([401, 403]).toContain(res3.status);
  });

  test("supports Vertex AI Express Mode (AQ.) and AI Studio (AIza) Gemini endpoints", async () => {
    const { buildGeminiEndpoint, getAiProviderStatus, testAiConnection } =
      await import("../src/lib/ai");

    process.env.GEMINI_API_KEY = "AQ.Ab8RN6DummyVertexExpressKeyExample1234567890";
    const status = getAiProviderStatus();
    expect(status.provider).toBe("gemini");
    expect(status.keyFormat).toBe("vertex_express");
    expect(buildGeminiEndpoint("gemini-2.5-flash", process.env.GEMINI_API_KEY)).toBe(
      "https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent"
    );

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const conn = await testAiConnection();
    expect(conn.ok).toBe(true);
    expect(conn.provider).toBe("gemini");
    expect(conn.keyFormat).toBe("vertex_express");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent",
      expect.objectContaining({
        headers: expect.objectContaining({
          "x-goog-api-key": "AQ.Ab8RN6DummyVertexExpressKeyExample1234567890",
        }),
      })
    );
  });

  test("getEmailConfigDiagnostics flags free webmail senders on Resend and sendTransactionalEmail falls back to SMTP", async () => {
    process.env.EMAIL_FROM = "TicketProm <ticketpromofficial@gmail.com>";
    const { getEmailConfigDiagnostics, sendTransactionalEmail } = await import(
      "../src/lib/notifications"
    );

    const blockedDiag = getEmailConfigDiagnostics();
    expect(blockedDiag.configured).toBe(true);
    expect(blockedDiag.isFreeWebmailSender).toBe(true);
    expect(blockedDiag.warning).toContain("@gmail.com");

    // Without SMTP configured, domain rejection includes actionable Resend hint
    sendEmailSpy.mockResolvedValueOnce({
      data: null,
      error: {
        message: "The gmail.com domain is not verified.",
      },
    });
    const blockedRes = await sendTransactionalEmail({
      to: "buyer@example.com",
      subject: "Test Blocked",
      html: "<p>Hello</p>",
    });
    expect(blockedRes.success).toBe(false);
    expect(blockedRes.error).toContain("onboarding@resend.dev");

    // With SMTP configured alongside a free webmail sender, routes via SMTP automatically
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_USER = "ticketpromofficial@gmail.com";
    process.env.SMTP_PASS = "app-password-123";

    const fallbackDiag = getEmailConfigDiagnostics();
    expect(fallbackDiag.provider).toBe("smtp");
    expect(fallbackDiag.warning).toBeNull();

    const smtpRes = await sendTransactionalEmail({
      to: "buyer@example.com",
      subject: "Test SMTP Fallback",
      html: "<p>Hello</p>",
    });
    expect(smtpRes.success).toBe(true);
    expect(smtpRes.providerUsed).toBe("smtp");
    expect(smtpSendMailSpy).toHaveBeenCalledTimes(1);

    // Custom verified domain tries Resend first and falls back to SMTP if Resend errors
    process.env.EMAIL_FROM = "TicketProm <tickets@ticketprom.co.ke>";
    sendEmailSpy.mockResolvedValueOnce({
      data: null,
      error: { message: "Temporary Resend outage" },
    });
    const retryRes = await sendTransactionalEmail({
      to: "buyer@example.com",
      subject: "Test Retry Fallback",
      html: "<p>Hello</p>",
    });
    expect(retryRes.success).toBe(true);
    expect(retryRes.providerUsed).toBe("smtp");
    expect(smtpSendMailSpy).toHaveBeenCalledTimes(2);
  });
});
