import { NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { hasValidAdminGate } from "@/lib/admin-gate";

export type UserRole = "buyer" | "organizer" | "gate_staff" | "admin";

export interface AuthProfile {
  id: string;
  full_name: string | null;
  phone: string | null;
  role: UserRole;
  is_active?: boolean;
  organization_name?: string | null;
  created_at?: string;
}

export interface AuthContext {
  user: {
    id: string;
    email?: string;
  };
  profile: AuthProfile;
}

/**
 * Pure helper to determine whether a loaded profile is active.
 */
export function isProfileActive(profile: Pick<AuthProfile, "is_active"> | null | undefined): boolean {
  if (!profile) return false;
  return profile.is_active !== false;
}

/**
 * Reads the current authenticated user & profile from Supabase SSR cookies.
 * Returns null if unauthenticated, disabled (`is_active === false`), or Supabase is not configured.
 */
export async function getAuthContext(): Promise<AuthContext | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;

  let profile: AuthProfile = {
    id: user.id,
    full_name: (user.user_metadata?.full_name as string) || null,
    phone: (user.user_metadata?.phone as string) || null,
    role: "buyer",
    is_active: true,
  };

  if (supabaseAdmin) {
    const { data: dbProfile } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, phone, role, is_active, organization_name, created_at")
      .eq("id", user.id)
      .maybeSingle();

    if (dbProfile) {
      if (!isProfileActive(dbProfile as AuthProfile)) {
        return null;
      }
      profile = dbProfile as AuthProfile;
    } else {
      // Ensure profile row exists
      await supabaseAdmin.from("profiles").upsert({
        id: user.id,
        full_name: profile.full_name,
        phone: profile.phone,
        role: "buyer",
        is_active: true,
      });
    }
  }

  return {
    user: { id: user.id, email: user.email },
    profile,
  };
}

/**
 * Guards an API route by role. Returns either `{ auth }` or a ready NextResponse error.
 */
export async function requireRole(
  allowedRoles: UserRole[]
): Promise<
  | { auth: AuthContext; errorResponse?: never }
  | { auth?: never; errorResponse: NextResponse }
> {
  // If strictly an admin route, require stealth ADMIN_ACCESS_KEY gate too
  if (allowedRoles.length === 1 && allowedRoles[0] === "admin") {
    const gateOk = await hasValidAdminGate();
    if (!gateOk) {
      return {
        errorResponse: NextResponse.json(
          { error: "Admin access key required" },
          { status: 403 }
        ),
      };
    }
  }

  const auth = await getAuthContext();
  if (!auth) {
    return {
      errorResponse: NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      ),
    };
  }

  if (!allowedRoles.includes(auth.profile.role)) {
    return {
      errorResponse: NextResponse.json(
        { error: "Forbidden: insufficient role permissions" },
        { status: 403 }
      ),
    };
  }

  return { auth };
}

export interface AuditLogInput {
  actorId?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  req?: NextRequest;
}

/**
 * Persists an administrative, payment, or gate action to `audit_logs`.
 * Fails silently if DB is offline so operational flows aren't blocked.
 */
export async function logAudit(input: AuditLogInput): Promise<void> {
  if (!supabaseAdmin) return;
  try {
    const ip =
      input.req?.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      input.req?.headers.get("x-real-ip") ||
      null;

    await supabaseAdmin.from("audit_logs").insert({
      actor_id: input.actorId || null,
      actor_email: input.actorEmail || null,
      action: input.action,
      entity_type: input.entityType || null,
      entity_id: input.entityId || null,
      metadata: input.metadata || {},
      ip_address: ip,
    });
  } catch (err) {
    console.warn("Audit log write skipped:", err);
  }
}
