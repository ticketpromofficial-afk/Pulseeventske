import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { isProfileActive } from "../src/lib/auth";
import { isEventInScope } from "../src/lib/access-control";
import {
  createTicketAccessToken,
  verifyTicketAccessToken,
  buildTicketPassPath,
  createOrderAccessToken,
  verifyOrderAccessToken,
} from "../src/lib/tickets";
import { resolveMpesaCallbackUrl, orderStore } from "../src/lib/mpesa";
import { getTrustedProxyIp } from "../src/lib/rate-limit";

describe("Phase 1 Security & Access Control", () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    process.env.TICKET_SIGNING_SECRET = "test-signing-secret-32-characters-long";
  });

  afterEach(() => {
    process.env = { ...prevEnv };
    vi.restoreAllMocks();
  });

  test("isProfileActive blocks disabled accounts", () => {
    expect(isProfileActive({ is_active: true })).toBe(true);
    expect(isProfileActive({ is_active: undefined })).toBe(true);
    expect(isProfileActive({ is_active: false })).toBe(false);
    expect(isProfileActive(null)).toBe(false);
  });

  test("Ticket and order access capability tokens verify safely", () => {
    const code = "TKT-AABBCC112233";
    const token = createTicketAccessToken(code);
    expect(token).toHaveLength(32);
    expect(verifyTicketAccessToken(code, token)).toBe(true);
    expect(verifyTicketAccessToken("tkt-aabbcc112233", token)).toBe(true);
    expect(verifyTicketAccessToken(code, "0".repeat(32))).toBe(false);
    expect(verifyTicketAccessToken(code, "")).toBe(false);

    const path = buildTicketPassPath(code);
    expect(path).toBe(`/tickets/${code}?t=${token}`);

    const orderId = "11111111-1111-4111-8111-111111111111";
    const oToken = createOrderAccessToken(orderId);
    expect(verifyOrderAccessToken(orderId, oToken)).toBe(true);
    expect(verifyOrderAccessToken(orderId, "bad")).toBe(false);
  });

  test("isEventInScope enforces organizer/staff event boundaries", () => {
    expect(isEventInScope({ scope: "all" }, "ev-1")).toBe(true);
    expect(isEventInScope({ scope: "list", eventIds: ["ev-1", "ev-2"] }, "ev-1")).toBe(true);
    expect(isEventInScope({ scope: "list", eventIds: ["ev-1", "ev-2"] }, "ev-3")).toBe(false);
    expect(isEventInScope({ scope: "list", eventIds: ["ev-1"] }, null)).toBe(false);
  });

  test("resolveMpesaCallbackUrl honors MPESA_CALLBACK_URL and attaches secret", () => {
    process.env.MPESA_CALLBACK_URL = "https://api.example.co.ke/mpesa/cb";
    process.env.MPESA_CALLBACK_SECRET = "cb-secret-123";
    expect(resolveMpesaCallbackUrl("http://localhost:3000")).toBe(
      "https://api.example.co.ke/mpesa/cb?token=cb-secret-123"
    );

    delete process.env.MPESA_CALLBACK_URL;
    process.env.NEXT_PUBLIC_BASE_URL = "https://pulseevents.co.ke/";
    expect(resolveMpesaCallbackUrl("http://localhost:3000")).toBe(
      "https://pulseevents.co.ke/api/mpesa/callback?token=cb-secret-123"
    );
  });

  test("getTrustedProxyIp resists spoofed leftmost X-Forwarded-For", () => {
    const req1 = new NextRequest("http://localhost/api/mpesa/callback", {
      headers: { "x-forwarded-for": "196.201.214.200, 10.0.0.5" },
    });
    expect(getTrustedProxyIp(req1)).toBe("10.0.0.5");

    const req2 = new NextRequest("http://localhost/api/mpesa/callback", {
      headers: {
        "x-forwarded-for": "1.2.3.4",
        "x-real-ip": "196.201.214.206",
      },
    });
    expect(getTrustedProxyIp(req2)).toBe("196.201.214.206");
  });

  test("POST /api/tickets/verify rejects unauthenticated requests with 401", async () => {
    const { POST } = await import("../src/app/api/tickets/verify/route");
    const req = new NextRequest("http://localhost/api/tickets/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "TKT-123456ABCDEF", hash: "abc" }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  test("GET /api/tickets/[code] blocks unauthenticated requests without token and does not leak hash", async () => {
    orderStore.set("ws_test_1", {
      orderId: "ord-test-1",
      checkoutRequestId: "ws_test_1",
      phone: "254712345678",
      amount: 1500,
      status: "paid",
      createdAt: Date.now(),
      tickets: [{ code: "TKT-TOKENCHECK1", hash: "secret-hmac-hash" }],
    });

    const { GET } = await import("../src/app/api/tickets/[code]/route");
    const unauthReq = new NextRequest("http://localhost/api/tickets/TKT-TOKENCHECK1");
    const unauthRes = await GET(unauthReq, {
      params: Promise.resolve({ code: "TKT-TOKENCHECK1" }),
    });
    expect(unauthRes.status).toBe(403);
    const unauthJson = await unauthRes.json();
    expect(unauthJson.requiresToken).toBe(true);
    expect(unauthJson.ticket).toBeUndefined();

    const token = createTicketAccessToken("TKT-TOKENCHECK1");
    const authReq = new NextRequest(
      `http://localhost/api/tickets/TKT-TOKENCHECK1?t=${token}`
    );
    const authRes = await GET(authReq, {
      params: Promise.resolve({ code: "TKT-TOKENCHECK1" }),
    });
    expect(authRes.status).toBe(200);
    const authJson = await authRes.json();
    expect(authJson.ticket.code).toBe("TKT-TOKENCHECK1");
    expect(authJson.ticket.hash).toBe("secret-hmac-hash");

    orderStore.delete("ws_test_1");
  });

  test("POST /api/mpesa/callback rejects invalid token when MPESA_CALLBACK_SECRET is set", async () => {
    process.env.MPESA_CALLBACK_SECRET = "super-secret-callback-token";
    const { POST } = await import("../src/app/api/mpesa/callback/route");

    const badReq = new NextRequest(
      "http://localhost/api/mpesa/callback?token=wrong",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ Body: { stkCallback: { CheckoutRequestID: "x", ResultCode: 0 } } }),
      }
    );
    const badRes = await POST(badReq);
    expect(badRes.status).toBe(403);
  });
});
