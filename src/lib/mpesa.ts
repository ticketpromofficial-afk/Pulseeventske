/**
 * M-Pesa Daraja API integration helpers.
 * Handles OAuth authentication (with token caching), STK Push (Lipa Na M-Pesa Online),
 * EAT timestamp formatting, Kenyan phone number normalization, and simulated fallbacks.
 */

function getDarajaConfig() {
  const consumerKey = (process.env.MPESA_CONSUMER_KEY ?? "").trim();
  const consumerSecret = (process.env.MPESA_CONSUMER_SECRET ?? "").trim();
  const passkey = (process.env.MPESA_PASSKEY ?? "").trim();
  const shortcode = (process.env.MPESA_SHORTCODE ?? "174379").trim();
  const storeNumber = (process.env.MPESA_STORE_NUMBER ?? "").trim();
  const transactionType =
    process.env.MPESA_TRANSACTION_TYPE === "CustomerBuyGoodsOnline"
      ? "CustomerBuyGoodsOnline"
      : "CustomerPayBillOnline";
  const env = process.env.MPESA_ENV === "production" ? "production" : "sandbox";
  const baseUrl =
    env === "production"
      ? "https://api.safaricom.co.ke"
      : "https://sandbox.safaricom.co.ke";

  return {
    consumerKey,
    consumerSecret,
    passkey,
    shortcode,
    storeNumber,
    transactionType,
    env,
    baseUrl,
  } as const;
}

/**
 * Resolves `BusinessShortCode` (Head Office / Store Number for BuyGoods) and `PartyB` (Till / PayBill).
 * In Safaricom Daraja `CustomerBuyGoodsOnline`, `BusinessShortCode` + `Password` use the Store/HO number,
 * while `PartyB` is the receiving Till number (`MPESA_SHORTCODE`).
 */
export function resolveDarajaShortcodes(cfg = getDarajaConfig()) {
  const businessShortCode =
    cfg.transactionType === "CustomerBuyGoodsOnline" && cfg.storeNumber
      ? cfg.storeNumber
      : cfg.shortcode;
  const partyB = cfg.shortcode;
  return { businessShortCode, partyB };
}

export function isDarajaConfigured(): boolean {
  const cfg = getDarajaConfig();
  return Boolean(
    cfg.consumerKey &&
      cfg.consumerSecret &&
      cfg.passkey &&
      !cfg.consumerKey.includes("your_") &&
      !cfg.consumerSecret.includes("your_")
  );
}

export function getMpesaConfigStatus() {
  const cfg = getDarajaConfig();
  return {
    configured: isDarajaConfigured(),
    env: cfg.env,
    transactionType: cfg.transactionType,
    shortcodeSet: Boolean(cfg.shortcode),
    storeNumberSet: Boolean(cfg.storeNumber),
    callbackUrlSet: Boolean(process.env.MPESA_CALLBACK_URL?.trim()),
    callbackAuthConfigured: Boolean(
      process.env.MPESA_CALLBACK_SECRET?.trim() ||
        process.env.ALLOW_UNAUTHENTICATED_MPESA_CALLBACK === "true"
    ),
  };
}

/**
 * Formats a Daraja timestamp (`YYYYMMDDHHmmss`) in East Africa Time (EAT, UTC+3).
 */
export function formatDarajaTimestamp(date: Date = new Date()): string {
  const eat = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  return eat.toISOString().replace(/[-T:Z.]/g, "").slice(0, 14);
}

export interface STKPushParams {
  phone: string;
  amount: number;
  accountRef: string;
  callbackUrl: string;
  description?: string;
}

export interface STKPushResponse {
  MerchantRequestID: string;
  CheckoutRequestID: string;
  ResponseCode: string;
  ResponseDescription: string;
  CustomerMessage: string;
}

/**
 * Normalizes Kenyan mobile numbers to international format: 2547XXXXXXXX or 2541XXXXXXXX
 * Handles 07..., 01..., +254..., 254..., and 7...
 */
export function normalizeKenyanPhone(input: string): {
  isValid: boolean;
  phone: string;
  error?: string;
} {
  const cleaned = input.replace(/[\s\-\(\)\+]/g, "");

  let normalized = cleaned;
  if (cleaned.startsWith("0")) {
    normalized = `254${cleaned.slice(1)}`;
  } else if (cleaned.startsWith("7") || cleaned.startsWith("1")) {
    normalized = `254${cleaned}`;
  } else if (cleaned.startsWith("254")) {
    normalized = cleaned;
  }

  // Safaricom / Airtel Kenya format: 254 followed by 7xx or 1xx and 7 digits (total 12 digits)
  const isValid = /^254[17]\d{8}$/.test(normalized);

  if (!isValid) {
    return {
      isValid: false,
      phone: normalized,
      error: "Please enter a valid Kenyan phone number (e.g., 0712 345 678 or 0110 123 456).",
    };
  }

  return {
    isValid: true,
    phone: normalized,
  };
}

/**
 * In-memory simulated orders store for sandbox/demo fallback when Supabase or Daraja is unconfigured.
 */
interface InMemoryOrder {
  orderId: string;
  checkoutRequestId: string;
  orderType?: "ticket" | "promotion" | "sponsorship" | "resale";
  sponsorshipId?: string;
  resaleListingId?: string;
  phone: string;
  amount: number;
  quantity?: number;
  eventId?: string;
  eventTitle?: string;
  tierId?: string;
  tierName?: string;
  promoPackage?: string;
  promoCode?: string;
  discountKes?: number;
  affiliateCode?: string;
  status: "pending" | "paid" | "failed" | "expired";
  mpesaReceipt?: string;
  failureReason?: string;
  resultCode?: string;
  createdAt: number;
  tickets?: { code: string; hash: string }[];
}

interface CachedDarajaToken {
  cacheKey: string;
  token: string;
  expiresAt: number;
}

declare global {
  var __pulseOrders: Map<string, InMemoryOrder> | undefined;
  var __pulseDarajaToken: CachedDarajaToken | undefined;
}

export const orderStore: Map<string, InMemoryOrder> =
  globalThis.__pulseOrders ?? (globalThis.__pulseOrders = new Map());

/**
 * Resolves the Daraja callback URL, preferring explicit `MPESA_CALLBACK_URL` when configured,
 * and attaching `MPESA_CALLBACK_SECRET` as `?token=...` if not already included.
 */
export function resolveMpesaCallbackUrl(reqOrigin: string): string {
  const explicit = process.env.MPESA_CALLBACK_URL?.trim();
  const vercelProd = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.replace(/^https?:\/\//, "")}`
    : "";
  const vercelPreview = process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL.replace(/^https?:\/\//, "")}`
    : "";
  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL ||
    vercelProd ||
    vercelPreview ||
    reqOrigin ||
    "http://localhost:3000";
  const raw =
    explicit && /^https?:\/\//i.test(explicit)
      ? explicit
      : `${baseUrl.replace(/\/$/, "")}/api/mpesa/callback`;

  const cbSecret = process.env.MPESA_CALLBACK_SECRET?.trim();
  if (!cbSecret) return raw;

  try {
    const u = new URL(raw);
    if (!u.searchParams.has("token")) {
      u.searchParams.set("token", cbSecret);
    }
    return u.toString();
  } catch {
    const sep = raw.includes("?") ? "&" : "?";
    return `${raw}${sep}token=${encodeURIComponent(cbSecret)}`;
  }
}

/**
 * Fetches OAuth bearer access token from Safaricom Daraja API (with in-memory TTL cache).
 */
export async function getAccessToken(): Promise<string> {
  const cfg = getDarajaConfig();
  if (!cfg.consumerKey || !cfg.consumerSecret) {
    throw new Error("M-Pesa Consumer Key or Secret not configured");
  }

  const cacheKey = `${cfg.env}:${cfg.consumerKey}`;
  const cached = globalThis.__pulseDarajaToken;
  if (cached && cached.cacheKey === cacheKey && cached.expiresAt > Date.now()) {
    return cached.token;
  }

  const auth = Buffer.from(
    `${cfg.consumerKey}:${cfg.consumerSecret}`
  ).toString("base64");

  const res = await fetch(
    `${cfg.baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
    {
      headers: { Authorization: `Basic ${auth}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    }
  );

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Failed to obtain Daraja access token: ${errorText}`);
  }

  const data = await res.json();
  const token = String(data.access_token || "");
  if (!token) {
    throw new Error("Daraja OAuth response missing access_token");
  }
  const expiresInSec = Math.max(120, Number(data.expires_in) || 3599);
  globalThis.__pulseDarajaToken = {
    cacheKey,
    token,
    expiresAt: Date.now() + (expiresInSec - 60) * 1000,
  };
  return token;
}

/**
 * Strips non-alphanumeric punctuation that Safaricom Daraja STK Push rejects (400.002.02).
 */
export function sanitizeDarajaText(
  raw: string | undefined,
  maxLen: number,
  fallback: string
): string {
  const cleaned = (raw || "")
    .replace(/[^A-Za-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const base = cleaned || fallback;
  return base.slice(0, maxLen).trim() || fallback.slice(0, maxLen);
}

/**
 * Initiates an M-Pesa STK Push (Lipa Na M-Pesa Online).
 * If Daraja credentials are fully set, sends live request.
 * Otherwise, generates a simulated sandbox response to allow full development & testing.
 */
export async function initiateSTKPush(
  params: STKPushParams
): Promise<STKPushResponse> {
  const norm = normalizeKenyanPhone(params.phone);
  if (!norm.isValid) {
    throw new Error(norm.error || "Invalid phone number");
  }

  // If live credentials are available, invoke Safaricom Daraja
  if (isDarajaConfigured()) {
    const cfg = getDarajaConfig();
    const { businessShortCode, partyB } = resolveDarajaShortcodes(cfg);
    const token = await getAccessToken();
    const timestamp = formatDarajaTimestamp();
    const password = Buffer.from(
      `${businessShortCode}${cfg.passkey}${timestamp}`
    ).toString("base64");

    const accountReference = sanitizeDarajaText(params.accountRef, 12, "TICKETPROM");
    const transactionDesc = sanitizeDarajaText(
      params.description || `TicketProm ${accountReference}`,
      13,
      "TicketProm"
    );

    const payload = {
      BusinessShortCode: businessShortCode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: cfg.transactionType,
      Amount: Math.max(1, Math.round(params.amount)),
      PartyA: norm.phone,
      PartyB: partyB,
      PhoneNumber: norm.phone,
      CallBackURL: params.callbackUrl,
      AccountReference: accountReference,
      TransactionDesc: transactionDesc,
    };

    const res = await fetch(`${cfg.baseUrl}/mpesa/stkpush/v1/processrequest`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });

    const data = await res.json();
    if (!res.ok || data.ResponseCode !== "0") {
      console.error("[Daraja STK Push Error]", {
        status: res.status,
        responseCode: data?.ResponseCode,
        errorCode: data?.errorCode,
        errorMessage: data?.errorMessage,
        responseDescription: data?.ResponseDescription,
      });
      throw new Error(
        data.errorMessage || data.ResponseDescription || "M-Pesa payment request rejected"
      );
    }

    return data as STKPushResponse;
  }

  // Fallback / Sandbox Demo Simulator:
  // Creates a realistic Daraja STK Push response
  const simulatedCheckoutId = `ws_CO_${Date.now()}_${Math.floor(
    100000 + Math.random() * 900000
  )}`;
  const simulatedMerchantId = `MR-${Date.now()}-${Math.floor(
    1000 + Math.random() * 9000
  )}`;

  return {
    MerchantRequestID: simulatedMerchantId,
    CheckoutRequestID: simulatedCheckoutId,
    ResponseCode: "0",
    ResponseDescription: "Success. Request accepted for processing",
    CustomerMessage: `Success. Request accepted for processing. M-Pesa prompt sent to ${norm.phone}`,
  };
}

export interface STKQueryResponse {
  ResultCode: string;
  ResultDesc: string;
  CheckoutRequestID: string;
  status: "paid" | "pending" | "failed";
  MpesaReceiptNumber?: string;
}

/**
 * Maps Safaricom Daraja STK result codes & descriptions into clear buyer-facing error messages.
 */
export function formatDarajaFailureMessage(
  resultCode?: string | number | null,
  resultDesc?: string | null
): string {
  const code = String(resultCode ?? "").trim();
  const desc = String(resultDesc ?? "").trim();
  const lower = desc.toLowerCase();

  if (code === "1032" || lower.includes("cancelled by user") || lower.includes("canceled by user")) {
    return "M-Pesa prompt was cancelled on your phone.";
  }
  if (
    code === "1037" ||
    lower.includes("ds timeout") ||
    lower.includes("cannot be reached") ||
    lower.includes("timed out")
  ) {
    return "M-Pesa prompt timed out before your PIN was entered. Ensure your phone is unlocked with active signal.";
  }
  if (code === "2001" || lower.includes("initiator information is invalid") || lower.includes("wrong pin")) {
    return "Incorrect M-Pesa PIN entered. Please check your PIN and retry again.";
  }
  if (code === "1" || lower.includes("balance is insufficient")) {
    return "Insufficient M-Pesa balance to complete this payment.";
  }
  if (code === "1019" || code === "2006" || lower.includes("expired")) {
    return "M-Pesa transaction expired or was declined.";
  }
  if (code === "1025" || code === "1036" || code === "9999") {
    return "Safaricom could not reach your phone in time. Please retry again.";
  }

  if (desc && !/no description provided/i.test(desc)) {
    return desc;
  }
  return "We apologize, we were unable to process your payment. Try again.";
}

/**
 * Queries Safaricom Daraja STK Push Query API as a fallback if callback is delayed.
 */
export async function querySTKPush(
  checkoutRequestId: string
): Promise<STKQueryResponse> {
  if (isDarajaConfigured()) {
    const cfg = getDarajaConfig();
    const { businessShortCode } = resolveDarajaShortcodes(cfg);
    const token = await getAccessToken();
    const timestamp = formatDarajaTimestamp();
    const password = Buffer.from(
      `${businessShortCode}${cfg.passkey}${timestamp}`
    ).toString("base64");

    const res = await fetch(`${cfg.baseUrl}/mpesa/stkpushquery/v1/query`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: businessShortCode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    let data: Record<string, unknown> = {};
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      return {
        ResultCode: "PENDING",
        ResultDesc: "Awaiting Safaricom confirmation",
        CheckoutRequestID: checkoutRequestId,
        status: "pending",
      };
    }

    const code = data.ResultCode !== undefined && data.ResultCode !== null
      ? String(data.ResultCode).trim()
      : "";
    const resultDesc = typeof data.ResultDesc === "string" ? data.ResultDesc : "";
    const errorCode = typeof data.errorCode === "string" ? data.errorCode : "";
    const errorMessage = typeof data.errorMessage === "string" ? data.errorMessage : "";

    if (code === "0") {
      const mpesaReceipt =
        typeof data.MpesaReceiptNumber === "string" && data.MpesaReceiptNumber.trim()
          ? data.MpesaReceiptNumber.trim()
          : undefined;
      return {
        ResultCode: "0",
        ResultDesc: resultDesc || "Paid",
        CheckoutRequestID: checkoutRequestId,
        status: "paid",
        ...(mpesaReceipt ? { MpesaReceiptNumber: mpesaReceipt } : {}),
      };
    }

    // Daraja returns 500.001.1001, empty ResultCode, 4999 ("still under processing"),
    // or non-2xx transient gateway/spike-arrest errors while user is still entering PIN.
    if (
      !res.ok ||
      errorCode === "500.001.1001" ||
      (errorCode && !code) ||
      code === "" ||
      code === "4999"
    ) {
      return {
        ResultCode: code || "PENDING",
        ResultDesc: errorMessage || resultDesc || "Still awaiting PIN",
        CheckoutRequestID: checkoutRequestId,
        status: "pending",
      };
    }

    return {
      ResultCode: code,
      ResultDesc: formatDarajaFailureMessage(code, resultDesc),
      CheckoutRequestID: checkoutRequestId,
      status: "failed",
    };
  }

  // Sandbox simulation mirror
  const mem = orderStore.get(checkoutRequestId);
  if (mem?.status === "paid") {
    return {
      ResultCode: "0",
      ResultDesc: "Confirmed in sandbox",
      CheckoutRequestID: checkoutRequestId,
      status: "paid",
    };
  }
  if (mem?.status === "failed") {
    return {
      ResultCode: mem.resultCode || "1032",
      ResultDesc:
        mem.failureReason ||
        formatDarajaFailureMessage(mem.resultCode || "1032", "Cancelled"),
      CheckoutRequestID: checkoutRequestId,
      status: "failed",
    };
  }
  return {
    ResultCode: "PENDING",
    ResultDesc: "Awaiting PIN",
    CheckoutRequestID: checkoutRequestId,
    status: "pending",
  };
}
