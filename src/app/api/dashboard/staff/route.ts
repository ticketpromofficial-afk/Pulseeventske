import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit } from "@/lib/auth";
import { canUserAccessEvent } from "@/lib/access-control";

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;
  if (!supabaseAdmin) return NextResponse.json({ error: "DB error" }, { status: 500 });

  try {
    const {
      eventId,
      email,
      fullName,
      password,
      gateName = "Main Gate",
      role = "scanner",
    } = await req.json();

    if (!eventId || !email) {
      return NextResponse.json(
        { error: "eventId and staff email are required." },
        { status: 400 }
      );
    }

    const allowed = await canUserAccessEvent(guard.auth, String(eventId));
    if (!allowed) {
      return NextResponse.json(
        { error: "Forbidden: you do not manage this event." },
        { status: 403 }
      );
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const staffRole = role === "manager" ? "manager" : "scanner";

    // Find existing profile by email, or create gate_staff account if password provided
    const { data: existingProf } = await supabaseAdmin
      .from("profiles")
      .select("id, email, full_name, role")
      .ilike("email", cleanEmail)
      .maybeSingle();

    let userId = existingProf?.id;

    if (!userId) {
      if (!password || String(password).length < 8) {
        return NextResponse.json(
          {
            error:
              "No existing user found for that email. Provide a temporary password (min 8 chars) to create their Gate Staff login.",
          },
          { status: 400 }
        );
      }

      const { data: created, error: createErr } =
        await supabaseAdmin.auth.admin.createUser({
          email: cleanEmail,
          password: String(password),
          email_confirm: true,
          user_metadata: { full_name: fullName || cleanEmail.split("@")[0] },
        });

      if (createErr || !created.user) {
        return NextResponse.json(
          { error: createErr?.message || "Failed to create gate staff user." },
          { status: 400 }
        );
      }
      userId = created.user.id;

      await supabaseAdmin.from("profiles").upsert({
        id: userId,
        email: cleanEmail,
        full_name: fullName || cleanEmail.split("@")[0],
        role: "gate_staff",
        is_active: true,
      });
    } else if (existingProf?.role === "buyer") {
      // Promote buyer account to gate_staff so middleware & scanner allow access
      await supabaseAdmin
        .from("profiles")
        .update({ role: "gate_staff" })
        .eq("id", userId);
    }

    const { data: assignment, error: assignErr } = await supabaseAdmin
      .from("event_staff")
      .upsert(
        {
          event_id: eventId,
          user_id: userId,
          role: staffRole,
          gate_name: String(gateName).slice(0, 60),
          invited_by: guard.auth.user.id,
          is_active: true,
        },
        { onConflict: "event_id,user_id" }
      )
      .select("*, events(title)")
      .single();

    if (assignErr) {
      return NextResponse.json({ error: assignErr.message }, { status: 500 });
    }

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "event_staff.assigned",
      entityType: "event_staff",
      entityId: assignment.id,
      metadata: { eventId, staffEmail: cleanEmail, staffRole, gateName },
      req,
    });

    return NextResponse.json({ success: true, assignment });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requireRole(["admin", "organizer"]);
  if (guard.errorResponse) return guard.errorResponse;
  if (!supabaseAdmin) return NextResponse.json({ error: "DB error" }, { status: 500 });

  const { id, isActive } = await req.json();
  const { data: row } = await supabaseAdmin
    .from("event_staff")
    .select("id, event_id")
    .eq("id", id)
    .maybeSingle();

  if (!row) {
    return NextResponse.json({ error: "Assignment not found" }, { status: 404 });
  }

  const allowed = await canUserAccessEvent(guard.auth, row.event_id);
  if (!allowed) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { error } = await supabaseAdmin
    .from("event_staff")
    .update({ is_active: Boolean(isActive) })
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
