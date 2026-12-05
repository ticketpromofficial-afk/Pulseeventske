import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

export const ADMIN_GATE_COOKIE = "pulse_admin_gate";

const DEFAULT_ADMIN_ACCESS_KEY = "Tickopromio@2030";

function getAdminSecret(): string | null {
  const configured = process.env.ADMIN_ACCESS_KEY?.trim();
  if (configured) {
    return configured.length >= 12 ? configured : null;
  }
  return DEFAULT_ADMIN_ACCESS_KEY;
}

function getSigningBase(): string {
  const adminKey = getAdminSecret() || "";
  const ticketSecret =
    process.env.TICKET_SIGNING_SECRET || process.env.TICKET_SECRET || "";
  return `${adminKey}:${ticketSecret}:pulse-admin-gate-v1`;
}

export function verifyAdminKey(candidate: string): boolean {
  const expected = getAdminSecret();
  if (!expected || !candidate) return false;
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(candidate.trim(), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function createAdminGateToken(ttlSeconds = 12 * 3600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = String(exp);
  const sig = createHmac("sha256", getSigningBase())
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifyAdminGateToken(token: string | undefined | null): boolean {
  if (!token || !getAdminSecret()) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const exp = Number(payload);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expectedSig = createHmac("sha256", getSigningBase())
    .update(payload)
    .digest("hex");
  const a = Buffer.from(expectedSig, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Checks whether the current request/session holds a valid Admin Access Gate
 * (either via signed HttpOnly cookie `pulse_admin_gate` or `x-admin-key` header).
 */
export async function hasValidAdminGate(req?: NextRequest): Promise<boolean> {
  if (req) {
    const headerKey = req.headers.get("x-admin-key");
    if (headerKey && verifyAdminKey(headerKey)) {
      return true;
    }
    const reqCookie = req.cookies.get(ADMIN_GATE_COOKIE)?.value;
    return verifyAdminGateToken(reqCookie);
  }

  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_GATE_COOKIE)?.value;
    return verifyAdminGateToken(token);
  } catch {
    return false;
  }
}
