import type { NextRequest } from "next/server";

interface Bucket {
  timestamps: number[];
}

declare global {
  var __pulseRateLimitStore: Map<string, Bucket> | undefined;
}

const store: Map<string, Bucket> =
  globalThis.__pulseRateLimitStore ??
  (globalThis.__pulseRateLimitStore = new Map());

export function getClientIp(req: NextRequest): string {
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[0];
    }
  }
  return "unknown";
}

/**
 * Extracts the trusted proxy-appended IP (rightmost XFF or x-real-ip) for security allowlists
 * so client-spoofed leftmost X-Forwarded-For headers cannot bypass IP allowlists.
 */
export function getTrustedProxyIp(req: NextRequest): string {
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  return "unknown";
}

/**
 * Sliding-window rate limiter.
 * Returns { allowed, remaining, retryAfterSeconds }.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const windowStart = now - windowMs;

  const existing = store.get(key) || { timestamps: [] };
  const recent = existing.timestamps.filter((t) => t > windowStart);

  if (recent.length >= maxRequests) {
    const oldest = recent[0] ?? now;
    const retryAfterMs = Math.max(1000, oldest + windowMs - now);
    store.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  recent.push(now);
  store.set(key, { timestamps: recent });

  // Periodic cleanup to keep memory bounded
  if (store.size > 5000) {
    for (const [k, b] of store.entries()) {
      if (b.timestamps.every((t) => t <= windowStart)) {
        store.delete(k);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSeconds: 0,
  };
}
