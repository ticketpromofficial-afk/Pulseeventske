import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  formatDarajaTimestamp,
  getMpesaConfigStatus,
  initiateSTKPush,
  normalizeKenyanPhone,
  resolveMpesaCallbackUrl,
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

  test("initiateSTKPush sends CustomerBuyGoodsOnline with SHORTCODE + STORE_NUMBER and caches OAuth token", async () => {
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
        expect(body.BusinessShortCode).toBe("4775224");
        expect(body.PartyB).toBe("4784863");
        expect(body.TransactionType).toBe("CustomerBuyGoodsOnline");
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

    const oauthCalls = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("/oauth/v1/generate")
    );
    const stkCalls = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("/mpesa/stkpush/v1/processrequest")
    );
    expect(oauthCalls).toHaveLength(1);
    expect(stkCalls).toHaveLength(2);
  });
});
