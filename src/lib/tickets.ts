import { randomBytes, createHmac, timingSafeEqual } from "crypto";

function getSigningSecret(): string {
  const secret = process.env.TICKET_SIGNING_SECRET || process.env.TICKET_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "TICKET_SIGNING_SECRET must be configured in production."
      );
    }
    return "pulse-events-dev-secret-change-me";
  }
  return secret;
}

export interface Ticket {
  id: string;
  eventId: string;
  tier: string;
  email: string;
  phone: string;
  issuedAt: string;
  hash: string;
}

export function generateTicketId(): string {
  return `TKT-${randomBytes(6).toString("hex").toUpperCase()}`;
}

export function hashTicket(ticketId: string): string {
  return createHmac("sha256", getSigningSecret())
    .update(ticketId.trim().toUpperCase())
    .digest("hex");
}

export function verifyTicket(ticketId: string, hash: string): boolean {
  if (!ticketId || !hash) return false;
  const expected = hashTicket(ticketId);
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(hash.trim(), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * Generates an unguessable capability token for retrieving a digital ticket pass URL
 * (`/tickets/[code]?t=...`) without exposing raw HMAC signing hashes publicly.
 */
export function createTicketAccessToken(ticketCode: string): string {
  return createHmac("sha256", getSigningSecret())
    .update(`pass-access:${ticketCode.trim().toUpperCase()}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyTicketAccessToken(
  ticketCode: string,
  token: string | null | undefined
): boolean {
  if (!ticketCode || !token) return false;
  const expected = createTicketAccessToken(ticketCode);
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(token.trim(), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

export function buildTicketPassPath(ticketCode: string): string {
  const clean = ticketCode.trim().toUpperCase();
  const token = createTicketAccessToken(clean);
  return `/tickets/${encodeURIComponent(clean)}?t=${encodeURIComponent(token)}`;
}

export function createOrderAccessToken(orderId: string): string {
  return createHmac("sha256", getSigningSecret())
    .update(`order-access:${orderId.trim()}`)
    .digest("hex")
    .slice(0, 32);
}

export function verifyOrderAccessToken(
  orderId: string,
  token: string | null | undefined
): boolean {
  if (!orderId || !token) return false;
  const expected = createOrderAccessToken(orderId);
  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(token.trim(), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

export function encodeQrPayload(code: string, hash: string): string {
  return JSON.stringify({ code: code.trim().toUpperCase(), hash });
}

export function parseQrPayload(raw: string): { code: string; hash?: string } {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as { code?: string; hash?: string };
      if (parsed.code) {
        return {
          code: String(parsed.code).trim().toUpperCase(),
          hash: parsed.hash ? String(parsed.hash).trim() : undefined,
        };
      }
    } catch {
      // Fall through to plain code parsing
    }
  }
  // Support URL format like https://.../tickets/TKT-XXXX?h=...
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const url = new URL(trimmed);
      const parts = url.pathname.split("/").filter(Boolean);
      const code = parts[parts.length - 1]?.toUpperCase() || "";
      const hash = url.searchParams.get("h") || undefined;
      if (code) return { code, hash };
    } catch {
      // Fall through
    }
  }
  return { code: trimmed.toUpperCase() };
}
