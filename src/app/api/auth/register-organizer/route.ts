import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { validateOrganizerSignup } from "@/lib/organizer-auth";
import { sendOrganizerWelcomeEmail } from "@/lib/notifications";

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`organizer_signup:${ip}`, 8, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many signup attempts. Try again in ${rl.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  if (!supabaseAdmin) {
    return NextResponse.json(
      { error: "Organizer accounts require Supabase Auth to be configured." },
      { status: 503 }
    );
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (serviceKey.startsWith("sb_publishable_")) {
    return NextResponse.json(
      {
        error:
          "Server configuration error: SUPABASE_SERVICE_ROLE_KEY is currently set to a publishable key instead of your Supabase secret/service_role key.",
      },
      { status: 500 }
    );
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const check = validateOrganizerSignup(body);
    if (!check.valid || !check.data) {
      return NextResponse.json(
        { error: check.error || "Invalid organizer signup details." },
        { status: 400 }
      );
    }

    const { fullName, organizationName, email, phone, password } = check.data;

    const { data: created, error: authErr } =
      await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          organization_name: organizationName,
          phone,
          account_type: "organizer",
        },
      });

    if (authErr || !created.user) {
      const msg = authErr?.message || "Failed to create organizer account.";
      const lower = msg.toLowerCase();
      if (lower.includes("invalid api key") || lower.includes("valid bearer token")) {
        return NextResponse.json(
          {
            error:
              "Server Supabase configuration mismatch: verify SUPABASE_SERVICE_ROLE_KEY in .env.local matches this project.",
          },
          { status: 500 }
        );
      }
      const isDuplicate =
        lower.includes("already") ||
        lower.includes("registered") ||
        lower.includes("exists");
      return NextResponse.json(
        {
          error: isDuplicate
            ? "An account with this email already exists. Please sign in instead."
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
        organization_name: organizationName,
        email,
        phone,
      };
      if (existingProfile.role !== "organizer") {
        updateFields.role = "organizer";
      }
      const { error: profUpdateErr } = await supabaseAdmin
        .from("profiles")
        .update(updateFields)
        .eq("id", created.user.id);
      if (profUpdateErr) {
        console.error("Organizer profile update error:", profUpdateErr);
        return NextResponse.json(
          { error: `Account created, but profile setup failed: ${profUpdateErr.message}` },
          { status: 500 }
        );
      }
    } else {
      const { error: profInsertErr } = await supabaseAdmin.from("profiles").insert({
        id: created.user.id,
        full_name: fullName,
        organization_name: organizationName,
        email,
        phone,
        role: "organizer",
        is_active: true,
      });
      if (profInsertErr) {
        console.error("Organizer profile insert error:", profInsertErr);
        return NextResponse.json(
          { error: `Account created, but profile setup failed: ${profInsertErr.message}` },
          { status: 500 }
        );
      }
    }

    await logAudit({
      actorId: created.user.id,
      actorEmail: email,
      action: "organizer.registered",
      entityType: "profile",
      entityId: created.user.id,
      metadata: { organizationName, phone },
      req,
    });

    const baseUrl = (
      process.env.NEXT_PUBLIC_BASE_URL ||
      req.nextUrl.origin ||
      "https://ticketprom.co.ke"
    ).replace(/\/$/, "");

    sendOrganizerWelcomeEmail({
      toEmail: email,
      name: fullName,
      organizationName,
      dashboardUrl: `${baseUrl}/dashboard`,
      loginUrl: `${baseUrl}/login`,
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        user: {
          id: created.user.id,
          email,
          fullName,
          organizationName,
          role: "organizer",
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/auth/register-organizer error:", error);
    return NextResponse.json(
      { error: "Failed to register organizer account." },
      { status: 500 }
    );
  }
}
