import { supabaseAdmin } from "@/lib/supabase/admin";
import { sendWaitlistAlertSMS } from "@/lib/notifications";

export interface WaitlistDispatchResult {
  notifiedCount: number;
  checkedEvents: number;
}

/**
 * Notifies un-notified waitlist subscribers for events/tiers that currently have
 * available inventory (after stale order expiry or organizer capacity increases).
 */
export async function dispatchWaitlistAlerts(params?: {
  eventId?: string;
  limitPerRun?: number;
}): Promise<WaitlistDispatchResult> {
  if (!supabaseAdmin) {
    return { notifiedCount: 0, checkedEvents: 0 };
  }

  const limit = Math.max(1, Math.min(50, params?.limitPerRun ?? 25));
  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke"
  ).replace(/\/$/, "");

  try {
    let query = supabaseAdmin
      .from("event_waitlist")
      .select(
        "id, event_id, tier_id, phone, notified_count, events(id, slug, title, status), ticket_tiers(id, name, capacity, sold, reserved)"
      )
      .is("notified_at", null)
      .order("created_at", { ascending: true })
      .limit(limit);

    if (params?.eventId) {
      query = query.eq("event_id", params.eventId);
    }

    const { data: rows, error } = await query;
    if (error || !rows || rows.length === 0) {
      return { notifiedCount: 0, checkedEvents: 0 };
    }

    let notifiedCount = 0;
    const seenEvents = new Set<string>();

    for (const row of rows) {
      const evObj = (Array.isArray(row.events) ? row.events[0] : row.events) as {
        id?: string;
        slug?: string;
        title?: string;
        status?: string;
      } | null;

      if (!evObj || evObj.status !== "published") continue;
      seenEvents.add(row.event_id);

      const tierObj = (Array.isArray(row.ticket_tiers)
        ? row.ticket_tiers[0]
        : row.ticket_tiers) as {
        id?: string;
        name?: string;
        capacity?: number;
        sold?: number;
        reserved?: number;
      } | null;

      let available = 0;
      if (tierObj) {
        available = Math.max(
          0,
          Number(tierObj.capacity || 0) -
            Number(tierObj.sold || 0) -
            Number(tierObj.reserved || 0)
        );
      } else {
        const { data: evTiers } = await supabaseAdmin
          .from("ticket_tiers")
          .select("capacity, sold, reserved")
          .eq("event_id", row.event_id);
        available = (evTiers || []).reduce(
          (sum, t) =>
            sum +
            Math.max(
              0,
              Number(t.capacity || 0) -
                Number(t.sold || 0) -
                Number(t.reserved || 0)
            ),
          0
        );
      }

      if (available <= 0) continue;

      const bookingUrl = `${baseUrl}/events/${evObj.slug || row.event_id}`;
      const smsRes = await sendWaitlistAlertSMS({
        phone: row.phone,
        eventTitle: evObj.title || "TicketProm Event",
        tierName: tierObj?.name || null,
        bookingUrl,
        availableCount: available,
      }).catch(() => ({ success: false }));

      if (smsRes.success) {
        await supabaseAdmin
          .from("event_waitlist")
          .update({
            notified_at: new Date().toISOString(),
            notified_count: Number(row.notified_count || 0) + 1,
          })
          .eq("id", row.id);
        notifiedCount += 1;
      }
    }

    return { notifiedCount, checkedEvents: seenEvents.size };
  } catch {
    return { notifiedCount: 0, checkedEvents: 0 };
  }
}
