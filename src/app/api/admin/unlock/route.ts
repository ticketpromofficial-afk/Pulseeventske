import { NextRequest, NextResponse } from "next/server";
import {
  ADMIN_GATE_COOKIE,
  createAdminGateToken,
  verifyAdminKey,
} from "@/lib/admin-gate";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { logAudit } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`admin_unlock:${ip}`, 8, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many key attempts. Wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const { accessKey } = await req.json();
    if (!verifyAdminKey(String(accessKey || ""))) {
      await logAudit({
        actorEmail: ip,
        action: "admin.unlock_denied",
        entityType: "security",
        req,
      });
      return NextResponse.json(
        { error: "Invalid admin access key." },
        { status: 403 }
      );
    }

    const token = createAdminGateToken(12 * 3600);
    const res = NextResponse.json({ success: true });
    res.cookies.set(ADMIN_GATE_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 12 * 3600,
    });

    await logAudit({
      actorEmail: ip,
      action: "admin.gate_unlocked",
      entityType: "security",
      req,
    });

    return res;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ success: true });
  res.cookies.set(ADMIN_GATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
