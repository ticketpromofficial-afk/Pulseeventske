import { supabaseAdmin } from "@/lib/supabase/admin";
import type { AuthContext } from "@/lib/auth";

export type EventScopeResult =
  | { scope: "all" }
  | { scope: "list"; eventIds: string[] };

/**
 * Pure check for whether a user with a given event scope can access `targetEventId`.
 */
export function isEventInScope(
  scope: EventScopeResult,
  targetEventId: string | null | undefined
): boolean {
  if (!targetEventId) return false;
  if (scope.scope === "all") return true;
  return scope.eventIds.includes(targetEventId);
}

/**
 * Resolves the set of event IDs a staff/organizer/admin user is authorized to manage or scan.
 * - `admin`: all events
 * - `organizer`: events where `organizer_id = user.id` OR active `event_staff` assignment
 * - `gate_staff`: events assigned in `event_staff` (with graceful legacy fallback if `event_staff` table is not yet populated for that staff account)
 */
export async function getAuthorizedEventScope(
  auth: AuthContext
): Promise<EventScopeResult> {
  if (auth.profile.role === "admin") {
    return { scope: "all" };
  }

  if (!supabaseAdmin) {
    return { scope: "list", eventIds: [] };
  }

  const allowed = new Set<string>();

  if (auth.profile.role === "organizer") {
    const { data: ownedEvents } = await supabaseAdmin
      .from("events")
      .select("id")
      .eq("organizer_id", auth.user.id);

    for (const ev of ownedEvents || []) {
      if (ev.id) allowed.add(ev.id);
    }
  }

  const { data: staffRows, error: staffErr } = await supabaseAdmin
    .from("event_staff")
    .select("event_id")
    .eq("user_id", auth.user.id)
    .eq("is_active", true);

  if (!staffErr && staffRows) {
    for (const row of staffRows) {
      if (row.event_id) allowed.add(row.event_id);
    }
  }

  // Backward-compatible legacy fallback for admin-created `gate_staff` prior to Phase 5 staff assignment UI
  if (
    auth.profile.role === "gate_staff" &&
    (staffErr || !staffRows || staffRows.length === 0)
  ) {
    return { scope: "all" };
  }

  return { scope: "list", eventIds: Array.from(allowed) };
}

export async function canUserAccessEvent(
  auth: AuthContext,
  eventId: string
): Promise<boolean> {
  const scope = await getAuthorizedEventScope(auth);
  return isEventInScope(scope, eventId);
}
