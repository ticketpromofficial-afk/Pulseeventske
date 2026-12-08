import { NextResponse } from "next/server";
import { getPlatformReadiness } from "@/lib/readiness";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  const readiness = await getPlatformReadiness();
  const healthy = readiness.database !== "error";

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      database: readiness.database,
      storageBucketReady: readiness.storageBucketReady,
      publishedEventsCount: readiness.publishedEventsCount,
      mpesa: readiness.mpesa,
      smsConfigured: readiness.smsConfigured,
      emailConfigured: readiness.emailConfigured,
      emailProvider: readiness.emailProvider,
      emailWarning: readiness.emailWarning,
      cronSecretConfigured: readiness.cronSecretConfigured,
      ai: readiness.ai,
      uptimeSeconds: Math.round(process.uptime()),
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503 }
  );
}
