import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/auth";
import {
  ADMIN_GATE_COOKIE,
  createAdminGateToken,
  verifyAdminKey,
} from "@/lib/admin-gate";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`admin_register:${ip}`, 8, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many admin registration attempts. Wait ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const fullName = String(body.fullName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const accessKey = String(body.accessKey || "");

    if (!verifyAdminKey(accessKey)) {
      await logAudit({
        actorEmail: email || ip,
        action: "admin.register_denied",
        entityType: "security",
        req,
      });
      return NextResponse.json(
        { error: "Invalid admin access key." },
        { status: 403 }
      );
    }

    if (!fullName || fullName.length < 2) {
      return NextResponse.json(
        { error: "Enter your full name." },
        { status: 400 }
      );
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "Enter a valid admin email address." },
        { status: 400 }
      );
    }
    if (!password || password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }

    if (!supabaseAdmin) {
      return NextResponse.json(
        { error: "Admin accounts require Supabase Auth to be configured." },
        { status: 503 }
      );
    }

    const { data: created, error: createErr } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          account_type: "admin",
        },
      });

    if (createErr || !created.user) {
      const msg = createErr?.message || "Could not create admin account.";
      const lower = msg.toLowerCase();
      const isDuplicate =
        lower.includes("already") ||
        lower.includes("registered") ||
        lower.includes("exists");
      return NextResponse.json(
        {
          error: isDuplicate
            ? "An account with this email already exists. Switch to Sign In instead."
            : msg,
        },
        { status: isDuplicate ? 409 : 400 }
      );
    }

    const { data: existingProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, role")
      .eq("id", created.user.id)
      .maybeSingle();

    if (existingProfile) {
      const updateFields: Record<string, unknown> = {
        full_name: fullName,
        email,
      };
      if (existingProfile.role !== "admin") {
        updateFields.role = "admin";
      }
      const { error: profErr } = await supabaseAdmin
        .from("profiles")
        .update(updateFields)
        .eq("id", created.user.id);
      if (profErr) {
        return NextResponse.json(
          { error: `Admin user created, but role update failed: ${profErr.message}` },
          { status: 500 }
        );
      }
    } else {
      const { error: insertErr } = await supabaseAdmin.from("profiles").insert({
        id: created.user.id,
        full_name: fullName,
        email,
        role: "admin",
        is_active: true,
      });
      if (insertErr) {
        return NextResponse.json(
          { error: `Admin user created, but profile insert failed: ${insertErr.message}` },
          { status: 500 }
        );
      }
    }

    const token = createAdminGateToken(12 * 3600);
    const res = NextResponse.json(
      {
        success: true,
        user: {
          id: created.user.id,
          email,
          fullName,
          role: "admin",
        },
      },
      { status: 201 }
    );
    res.cookies.set(ADMIN_GATE_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 12 * 3600,
    });

    await logAudit({
      actorId: created.user.id,
      actorEmail: email,
      action: "admin.registered",
      entityType: "profile",
      entityId: created.user.id,
      req,
    });

    return res;
  } catch (err) {
    console.error("POST /api/admin/register error:", err);
    return NextResponse.json(
      { error: "Failed to create admin account." },
      { status: 500 }
    );
  }
}
