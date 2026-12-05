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
  orderType?: "ticket" | "promotion" | "sponsorship";
  sponsorshipId?: string;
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
    const token = await getAccessToken();
    const timestamp = formatDarajaTimestamp();
    const password = Buffer.from(
      `${cfg.shortcode}${cfg.passkey}${timestamp}`
    ).toString("base64");

    const partyB =
      cfg.transactionType === "CustomerBuyGoodsOnline" && cfg.storeNumber
        ? cfg.storeNumber
        : cfg.shortcode;

    const payload = {
      BusinessShortCode: cfg.shortcode,
      Password: password,
      Timestamp: timestamp,
      TransactionType: cfg.transactionType,
      Amount: Math.max(1, Math.round(params.amount)),
      PartyA: norm.phone,
      PartyB: partyB,
      PhoneNumber: norm.phone,
      CallBackURL: params.callbackUrl,
      AccountReference: params.accountRef.slice(0, 12),
      TransactionDesc: (params.description || `TicketProm ${params.accountRef}`).slice(0, 13),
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
      throw new Error(
        data.errorMessage || data.ResponseDescription || "M-Pesa STK Push rejected"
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
    CustomerMessage: `Success. Request accepted for processing. STK prompt sent to ${norm.phone}`,
  };
}

export interface STKQueryResponse {
  ResultCode: string;
  ResultDesc: string;
  CheckoutRequestID: string;
  status: "paid" | "pending" | "failed";
}

/**
 * Queries Safaricom Daraja STK Push Query API as a fallback if callback is delayed.
 */
export async function querySTKPush(
  checkoutRequestId: string
): Promise<STKQueryResponse> {
  if (isDarajaConfigured()) {
    const cfg = getDarajaConfig();
    const token = await getAccessToken();
    const timestamp = formatDarajaTimestamp();
    const password = Buffer.from(
      `${cfg.shortcode}${cfg.passkey}${timestamp}`
    ).toString("base64");

    const res = await fetch(`${cfg.baseUrl}/mpesa/stkpushquery/v1/query`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: cfg.shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });

    const data = await res.json();
    const code = String(data.ResultCode ?? "");
    if (code === "0") {
      return {
        ResultCode: "0",
        ResultDesc: data.ResultDesc || "Paid",
        CheckoutRequestID: checkoutRequestId,
        status: "paid",
      };
    }
    if (data.errorCode === "500.001.1001" || code === "") {
      return {
        ResultCode: code || "PENDING",
        ResultDesc: data.errorMessage || data.ResultDesc || "Still awaiting PIN",
        CheckoutRequestID: checkoutRequestId,
        status: "pending",
      };
    }
    return {
      ResultCode: code,
      ResultDesc: data.ResultDesc || "Payment cancelled or failed",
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
  return {
    ResultCode: mem?.status === "failed" ? "1032" : "PENDING",
    ResultDesc: mem?.status === "failed" ? "Cancelled" : "Awaiting PIN",
    CheckoutRequestID: checkoutRequestId,
    status: mem?.status === "failed" ? "failed" : "pending",
  };
}
