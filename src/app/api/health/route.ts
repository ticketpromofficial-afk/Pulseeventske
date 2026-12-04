import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  let dbStatus: "ok" | "unconfigured" | "error" = "unconfigured";

  if (supabaseAdmin) {
    try {
      const { error } = await supabaseAdmin
        .from("events")
        .select("id", { count: "exact", head: true });
      dbStatus = error ? "error" : "ok";
    } catch {
      dbStatus = "error";
    }
  }

  const healthy = dbStatus !== "error";
  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      database: dbStatus,
      uptimeSeconds: Math.round(process.uptime()),
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503 }
  );
}
