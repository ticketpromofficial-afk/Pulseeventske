import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  getAccessToken,
  getMpesaConfigStatus,
  isDarajaConfigured,
  resolveDarajaShortcodes,
  resolveMpesaCallbackUrl,
} from "@/lib/mpesa";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  const status = getMpesaConfigStatus();
  const shortcodes = resolveDarajaShortcodes();
  const callbackPreviewUrl = resolveMpesaCallbackUrl(req.nextUrl.origin);
  let callbackHost = "";
  let hasCallbackToken = false;
  try {
    const parsed = new URL(callbackPreviewUrl);
    callbackHost = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
    hasCallbackToken = parsed.searchParams.has("token");
  } catch {
    callbackHost = "invalid";
  }

  let oauthReachable = false;
  let oauthError: string | null = null;
  if (isDarajaConfigured()) {
    try {
      const token = await getAccessToken();
      oauthReachable = Boolean(token);
    } catch (err) {
      oauthError = err instanceof Error ? err.message : "OAuth verification failed";
    }
  }

  return NextResponse.json({
    success: oauthReachable,
    configured: status.configured,
    env: status.env,
    transactionType: status.transactionType,
    businessShortCodeSet: Boolean(shortcodes.businessShortCode),
    partyBSet: Boolean(shortcodes.partyB),
    callbackEndpoint: callbackHost,
    callbackAuthConfigured: status.callbackAuthConfigured,
    hasCallbackToken,
    oauthReachable,
    oauthError,
  });
}
