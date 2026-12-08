import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, logAudit, type UserRole } from "@/lib/auth";
import { verifyAdminKey } from "@/lib/admin-gate";

export const dynamic = "force-dynamic";

const VALID_ROLES: UserRole[] = ["buyer", "organizer", "gate_staff", "admin"];

export async function GET() {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const { data: profiles, error } = await supabaseAdmin
    .from("profiles")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, users: profiles || [] });
}

export async function POST(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  try {
    const body = await req.json();
    const { email, password, fullName, phone, role = "organizer", adminAccessKey } = body;

    if (!verifyAdminKey(String(adminAccessKey || ""))) {
      return NextResponse.json(
        { error: "Valid Admin Access Key is required to create accounts." },
        { status: 403 }
      );
    }

    if (!email || !password || !VALID_ROLES.includes(role)) {
      return NextResponse.json(
        { error: "Valid email, password, and role are required." },
        { status: 400 }
      );
    }

    const { data: created, error: createErr } =
      await supabaseAdmin.auth.admin.createUser({
        email: String(email).trim(),
        password: String(password),
        email_confirm: true,
        user_metadata: { full_name: fullName || "" },
      });

    if (createErr || !created.user) {
      return NextResponse.json(
        { error: createErr?.message || "Failed to create user" },
        { status: 400 }
      );
    }

    const { data: existingProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, role")
      .eq("id", created.user.id)
      .maybeSingle();

    const profileRes = existingProfile
      ? await supabaseAdmin
          .from("profiles")
          .update({
            email: created.user.email,
            full_name: fullName || created.user.email?.split("@")[0] || "Staff",
            phone: phone || null,
            ...(existingProfile.role !== role ? { role } : {}),
          })
          .eq("id", created.user.id)
          .select()
          .single()
      : await supabaseAdmin
          .from("profiles")
          .insert({
            id: created.user.id,
            email: created.user.email,
            full_name: fullName || created.user.email?.split("@")[0] || "Staff",
            phone: phone || null,
            role,
            is_active: true,
          })
          .select()
          .single();

    const { data: profile, error: profErr } = profileRes;

    if (profErr) {
      return NextResponse.json({ error: profErr.message }, { status: 500 });
    }

    await logAudit({
      actorId: guard.auth.user.id,
      actorEmail: guard.auth.user.email,
      action: "user.created",
      entityType: "profile",
      entityId: created.user.id,
      metadata: { email: created.user.email, role },
      req,
    });

    return NextResponse.json({ success: true, user: profile });
  } catch (error) {
    console.error("Create user error:", error);
    return NextResponse.json({ error: "Failed to create user" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const body = await req.json();
  const { userId, role, isActive, newPassword } = body as {
    userId: string;
    role?: UserRole;
    isActive?: boolean;
    newPassword?: string;
  };

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  if (userId === guard.auth.user.id && ((role && role !== "admin") || isActive === false)) {
    return NextResponse.json(
      { error: "You cannot demote or disable your own active admin account." },
      { status: 400 }
    );
  }

  if (typeof newPassword === "string" && newPassword.trim().length > 0) {
    if (newPassword.trim().length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters." },
        { status: 400 }
      );
    }
    const { error: pwErr } = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password: newPassword.trim(),
    });
    if (pwErr) {
      return NextResponse.json({ error: pwErr.message }, { status: 500 });
    }
  }

  const updates: Record<string, unknown> = {};
  if (role && VALID_ROLES.includes(role)) updates.role = role;
  if (typeof isActive === "boolean") {
    updates.is_active = isActive;
    await supabaseAdmin.auth.admin
      .updateUserById(userId, { ban_duration: isActive ? "none" : "876000h" })
      .catch(() => {});
  }

  let data = null;
  if (Object.keys(updates).length > 0) {
    const res = await supabaseAdmin
      .from("profiles")
      .update(updates)
      .eq("id", userId)
      .select()
      .single();
    if (res.error) {
      return NextResponse.json({ error: res.error.message }, { status: 500 });
    }
    data = res.data;
  }

  await logAudit({
    actorId: guard.auth.user.id,
    actorEmail: guard.auth.user.email,
    action: newPassword ? "user.password_reset" : "user.updated",
    entityType: "profile",
    entityId: userId,
    metadata: newPassword ? { passwordReset: true, ...updates } : updates,
    req,
  });

  return NextResponse.json({ success: true, user: data });
}

export async function DELETE(req: NextRequest) {
  const guard = await requireRole(["admin"]);
  if (guard.errorResponse) return guard.errorResponse;

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "Supabase not configured" }, { status: 500 });
  }

  const queryId = req.nextUrl.searchParams.get("id");
  let bodyId = "";
  if (!queryId) {
    const body = await req.json().catch(() => ({}));
    bodyId = typeof body?.userId === "string" ? body.userId.trim() : "";
  }
  const userId = (queryId || bodyId).trim();

  if (!userId) {
    return NextResponse.json({ error: "userId is required" }, { status: 400 });
  }

  if (userId === guard.auth.user.id) {
    return NextResponse.json(
      { error: "You cannot delete your own active admin account." },
      { status: 400 }
    );
  }

  const { data: targetProfile } = await supabaseAdmin
    .from("profiles")
    .select("id, email, role")
    .eq("id", userId)
    .maybeSingle();

  if (targetProfile?.role === "admin") {
    const { data: adminRows } = await supabaseAdmin
      .from("profiles")
      .select("id")
      .eq("role", "admin")
      .eq("is_active", true);
    if ((adminRows || []).length <= 1) {
      return NextResponse.json(
        { error: "Cannot delete the last active admin account." },
        { status: 400 }
      );
    }
  }

  const { error: delAuthErr } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (delAuthErr && !delAuthErr.message.toLowerCase().includes("not found")) {
    return NextResponse.json({ error: delAuthErr.message }, { status: 500 });
  }

  const { error: delProfErr } = await supabaseAdmin
    .from("profiles")
    .delete()
    .eq("id", userId);

  if (delProfErr) {
    return NextResponse.json({ error: delProfErr.message }, { status: 500 });
  }

  await logAudit({
    actorId: guard.auth.user.id,
    actorEmail: guard.auth.user.email,
    action: "user.deleted",
    entityType: "profile",
    entityId: userId,
    metadata: { email: targetProfile?.email || null, role: targetProfile?.role || null },
    req,
  });

  return NextResponse.json({ success: true, deletedId: userId });
}
