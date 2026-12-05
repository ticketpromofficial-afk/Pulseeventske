import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getMpesaConfigStatus } from "@/lib/mpesa";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  let dbStatus: "ok" | "unconfigured" | "error" = "unconfigured";

  if (supabaseAdmin) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const pingPromise = supabaseAdmin
        .from("events")
        .select("id", { count: "exact", head: true });
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Health ping timeout")), 2500);
      });
      const { error } = await Promise.race([pingPromise, timeoutPromise]);
      dbStatus = error ? "error" : "ok";
    } catch {
      dbStatus = "error";
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const mpesa = getMpesaConfigStatus();
  const healthy = dbStatus !== "error";
  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      database: dbStatus,
      mpesa,
      uptimeSeconds: Math.round(process.uptime()),
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503 }
  );
}
