import { NextRequest, NextResponse } from "next/server";
import { requireRole, logAudit } from "@/lib/auth";
import { testAiConnection } from "@/lib/ai";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  const result = await testAiConnection();

  await logAudit({
    actorId: guard.auth.user.id,
    actorEmail: guard.auth.user.email,
    action: "admin.ai_test",
    entityType: "system",
    metadata: result,
    req,
  });

  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
