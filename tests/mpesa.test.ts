import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  formatDarajaFailureMessage,
  formatDarajaTimestamp,
  getMpesaConfigStatus,
  initiateSTKPush,
  normalizeKenyanPhone,
  querySTKPush,
  resolveDarajaShortcodes,
  resolveMpesaCallbackUrl,
  sanitizeDarajaText,
} from "../src/lib/mpesa";

describe("normalizeKenyanPhone", () => {
  test("normalizes 07xx and 01xx numbers", () => {
    expect(normalizeKenyanPhone("0712 345 678")).toEqual({
      isValid: true,
      phone: "254712345678",
    });
    expect(normalizeKenyanPhone("0110-123-456")).toEqual({
      isValid: true,
      phone: "254110123456",
    });
  });

  test("normalizes +254 and 254 numbers", () => {
    expect(normalizeKenyanPhone("+254722111222")).toEqual({
      isValid: true,
      phone: "254722111222",
    });
    expect(normalizeKenyanPhone("254701999888")).toEqual({
      isValid: true,
      phone: "254701999888",
    });
  });

  test("rejects invalid numbers", () => {
    expect(normalizeKenyanPhone("0812345678").isValid).toBe(false);
    expect(normalizeKenyanPhone("12345").isValid).toBe(false);
  });
});

describe("Daraja STK Push configuration & payload", () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    globalThis.__pulseDarajaToken = undefined;
  });

  afterEach(() => {
    process.env = { ...prevEnv };
    globalThis.__pulseDarajaToken = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test("formatDarajaTimestamp formats YYYYMMDDHHmmss in EAT (UTC+3)", () => {
    const utcMidnight = new Date("2026-12-05T00:00:00.000Z");
    expect(formatDarajaTimestamp(utcMidnight)).toBe("20261205030000");
  });

  test("resolveDarajaShortcodes maps Head Office Store Number to BusinessShortCode and Till to PartyB for BuyGoods", () => {
    process.env.MPESA_SHORTCODE = "4775224";
    process.env.MPESA_STORE_NUMBER = "4784863";
    process.env.MPESA_TRANSACTION_TYPE = "CustomerBuyGoodsOnline";
    expect(resolveDarajaShortcodes()).toEqual({
      businessShortCode: "4784863",
      partyB: "4775224",
    });

    process.env.MPESA_TRANSACTION_TYPE = "CustomerPayBillOnline";
    expect(resolveDarajaShortcodes()).toEqual({
      businessShortCode: "4775224",
      partyB: "4775224",
    });
  });

  test("initiateSTKPush and querySTKPush send Head Office BusinessShortCode (4784863) and Till PartyB (4775224) and cache OAuth token", async () => {
    process.env.MPESA_ENV = "production";
    process.env.MPESA_CONSUMER_KEY = "live_key_abc";
    process.env.MPESA_CONSUMER_SECRET = "live_sec_xyz";
    process.env.MPESA_PASSKEY = "live_passkey_123";
    process.env.MPESA_SHORTCODE = "4775224";
    process.env.MPESA_STORE_NUMBER = "4784863";
    process.env.MPESA_TRANSACTION_TYPE = "CustomerBuyGoodsOnline";
    process.env.MPESA_CALLBACK_URL = "https://ticketprom.co.ke/api/mpesa/callback";
    process.env.MPESA_CALLBACK_SECRET = "cb_secret_token";

    const status = getMpesaConfigStatus();
    expect(status).toEqual({
      configured: true,
      env: "production",
      transactionType: "CustomerBuyGoodsOnline",
      shortcodeSet: true,
      storeNumberSet: true,
      callbackUrlSet: true,
      callbackAuthConfigured: true,
    });

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/oauth/v1/generate")) {
        return new Response(
          JSON.stringify({ access_token: "tok_live_123", expires_in: "3599" }),
          { status: 200 }
        );
      }
      if (url.includes("/mpesa/stkpush/v1/processrequest")) {
        const body = JSON.parse(String(init?.body || "{}"));
        expect(body.BusinessShortCode).toBe("4784863");
        expect(body.PartyB).toBe("4775224");
        expect(body.TransactionType).toBe("CustomerBuyGoodsOnline");
        expect(
          Buffer.from(body.Password, "base64").toString("utf8")
        ).toMatch(/^4784863live_passkey_123\d{14}$/);
        expect(body.PartyA).toBe("254712345678");
        expect(body.PhoneNumber).toBe("254712345678");
        expect(body.Amount).toBe(1500);
        expect(body.CallBackURL).toBe(
          "https://ticketprom.co.ke/api/mpesa/callback?token=cb_secret_token"
        );
        return new Response(
          JSON.stringify({
            MerchantRequestID: "MR-1",
            CheckoutRequestID: "ws_CO_live_1",
            ResponseCode: "0",
            ResponseDescription: "Success",
            CustomerMessage: "Success",
          }),
          { status: 200 }
        );
      }
      if (url.includes("/mpesa/stkpushquery/v1/query")) {
        const body = JSON.parse(String(init?.body || "{}"));
        expect(body.BusinessShortCode).toBe("4784863");
        expect(
          Buffer.from(body.Password, "base64").toString("utf8")
        ).toMatch(/^4784863live_passkey_123\d{14}$/);
        expect(body.CheckoutRequestID).toBe("ws_CO_live_1");
        return new Response(
          JSON.stringify({
            ResultCode: "0",
            ResultDesc: "The service request is processed successfully.",
          }),
          { status: 200 }
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    vi.stubGlobal("fetch", fetchMock);

    const callbackUrl = resolveMpesaCallbackUrl("https://ticketprom.co.ke");
    await initiateSTKPush({
      phone: "0712 345 678",
      amount: 1500,
      accountRef: "TICKETPROM",
      callbackUrl,
    });
    await initiateSTKPush({
      phone: "0712 345 678",
      amount: 1500,
      accountRef: "TICKETPROM",
      callbackUrl,
    });

    const queryResult = await querySTKPush("ws_CO_live_1");
    expect(queryResult.status).toBe("paid");

    const oauthCalls = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("/oauth/v1/generate")
    );
    const stkCalls = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("/mpesa/stkpush/v1/processrequest")
    );
    const queryCalls = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("/mpesa/stkpushquery/v1/query")
    );
    expect(oauthCalls).toHaveLength(1);
    expect(stkCalls).toHaveLength(2);
    expect(queryCalls).toHaveLength(1);
  });

  test("querySTKPush treats 4999 and transient gateway errors as pending and maps 1032/1037/2001/1 failures accurately", async () => {
    process.env.MPESA_ENV = "production";
    process.env.MPESA_CONSUMER_KEY = "live_key_abc";
    process.env.MPESA_CONSUMER_SECRET = "live_sec_xyz";
    process.env.MPESA_PASSKEY = "live_passkey_123";
    process.env.MPESA_SHORTCODE = "4775224";

    const responses: Array<Response> = [
      new Response(JSON.stringify({ access_token: "tok_1", expires_in: "3599" }), { status: 200 }),
      // 4999 still processing -> must NOT abort prematurely
      new Response(JSON.stringify({ ResultCode: "4999", ResultDesc: "The transaction is still under processing" }), { status: 200 }),
      // Gateway rate-limit / non-2xx -> must stay pending
      new Response(JSON.stringify({ errorCode: "500.003.02", errorMessage: "Spike arrest" }), { status: 429 }),
      // 1032 Cancelled by user
      new Response(JSON.stringify({ ResultCode: "1032", ResultDesc: "Request cancelled by user" }), { status: 200 }),
      // 1037 DS timeout
      new Response(JSON.stringify({ ResultCode: "1037", ResultDesc: "DS timeout user cannot be reached" }), { status: 200 }),
      // 2001 Wrong PIN
      new Response(JSON.stringify({ ResultCode: "2001", ResultDesc: "The initiator information is invalid." }), { status: 200 }),
      // 1 Insufficient balance
      new Response(JSON.stringify({ ResultCode: "1", ResultDesc: "The balance is insufficient for the transaction." }), { status: 200 }),
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => responses.shift() || new Response("{}", { status: 500 }))
    );

    const r4999 = await querySTKPush("ws_CO_1");
    expect(r4999.status).toBe("pending");

    const rRateLimit = await querySTKPush("ws_CO_1");
    expect(rRateLimit.status).toBe("pending");

    const rCancelled = await querySTKPush("ws_CO_1");
    expect(rCancelled.status).toBe("failed");
    expect(rCancelled.ResultDesc).toContain("cancelled");

    const rTimeout = await querySTKPush("ws_CO_1");
    expect(rTimeout.status).toBe("failed");
    expect(rTimeout.ResultDesc).toContain("timed out");

    const rWrongPin = await querySTKPush("ws_CO_1");
    expect(rWrongPin.status).toBe("failed");
    expect(rWrongPin.ResultDesc).toContain("Incorrect M-Pesa PIN");

    const rLowBal = await querySTKPush("ws_CO_1");
    expect(rLowBal.status).toBe("failed");
    expect(rLowBal.ResultDesc).toContain("Insufficient M-Pesa balance");

    expect(formatDarajaFailureMessage("1032", "Request cancelled by user")).toContain("cancelled");
  });

  test("sanitizeDarajaText strips Daraja-unsafe punctuation and enforces length bounds", () => {
    expect(sanitizeDarajaText("VIP (Phase 2) + Drinks & Lounge", 13, "TicketProm")).toBe(
      "VIP Phase 2 D"
    );
    expect(sanitizeDarajaText("TICKET-PROM:2026", 12, "TICKETPROM")).toBe("TICKET PROM");
    expect(sanitizeDarajaText("!!!", 12, "TICKETPROM")).toBe("TICKETPROM");
  });
});
