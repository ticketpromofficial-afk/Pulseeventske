import { afterEach, describe, expect, test, vi } from "vitest";
import { filterEndedEvents, isEventEnded } from "@/lib/events-data";

describe("Phase 1: Live Event Catalog Integrity & Past-Event Filtering", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@/lib/supabase/admin");
    vi.doUnmock("@/lib/cms");
  });

  test("isEventEnded checks endsAt first and falls back to startsAt + 12h", () => {
    const now = new Date("2026-12-06T12:00:00+03:00").getTime();

    expect(
      isEventEnded(
        {
          startsAt: "2026-12-06T09:00:00+03:00",
          endsAt: "2026-12-06T11:00:00+03:00",
        },
        now
      )
    ).toBe(true);

    expect(
      isEventEnded(
        {
          startsAt: "2026-12-06T09:00:00+03:00",
          endsAt: "2026-12-06T22:00:00+03:00",
        },
        now
      )
    ).toBe(false);

    // No endsAt, started 2 hours ago -> still active (within 12h window)
    expect(
      isEventEnded({ startsAt: "2026-12-06T10:00:00+03:00", endsAt: null }, now)
    ).toBe(false);

    // No endsAt, started 14 hours ago -> ended
    expect(
      isEventEnded({ startsAt: "2026-12-05T22:00:00+03:00", endsAt: null }, now)
    ).toBe(true);
  });

  test("filterEndedEvents consistently hides ended events unless history is requested", () => {
    const now = new Date("2026-12-21T12:00:00+03:00").getTime();
    const events = [
      { id: "past", startsAt: "2026-12-20T10:00:00+03:00", endsAt: null },
      { id: "current", startsAt: "2026-12-21T10:00:00+03:00", endsAt: "2026-12-21T13:00:00+03:00" },
    ];

    expect(filterEndedEvents(events, false, now).map((event) => event.id)).toEqual(["current"]);
    expect(filterEndedEvents(events, true, now)).toEqual(events);
  });

  test("getPublishedEvents returns empty array with source=supabase instead of fake seed fallback when Supabase has 0 events", async () => {
    vi.resetModules();
    vi.doMock("@/lib/cms", () => ({
      getSiteCms: async () => ({ platform: { serviceFeePct: 5 } }),
    }));
    vi.doMock("@/lib/supabase/admin", () => ({
      supabaseAdmin: {
        from: () => {
          const chain: Record<string, unknown> = {
            select: () => chain,
            eq: () => chain,
            ilike: () => chain,
            or: () => chain,
            order: () => chain,
            then: (resolve: (val: { data: unknown[]; error: null }) => void) =>
              resolve({ data: [], error: null }),
          };
          return chain;
        },
      },
    }));

    const { getPublishedEvents } = await import("@/lib/events-data");
    const res = await getPublishedEvents();
    expect(res.source).toBe("supabase");
    expect(res.events).toEqual([]);
  });

  test("getPublishedEvents filters ended events by default and retains upcoming events", async () => {
    vi.resetModules();
    vi.doMock("@/lib/cms", () => ({
      getSiteCms: async () => ({ platform: { serviceFeePct: 5 } }),
    }));
    const pastIso = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    const futureIso = new Date(Date.now() + 72 * 3600 * 1000).toISOString();

    vi.doMock("@/lib/supabase/admin", () => ({
      supabaseAdmin: {
        from: (table: string) => {
          if (table === "orders") {
            const chain: Record<string, unknown> = {
              select: () => chain,
              in: () => chain,
              eq: () => chain,
              gte: async () => ({ data: [], error: null }),
            };
            return chain;
          }
          const chain: Record<string, unknown> = {
            select: () => chain,
            eq: () => chain,
            ilike: () => chain,
            or: () => chain,
            order: () => chain,
            then: (resolve: (val: { data: unknown[]; error: null }) => void) =>
              resolve({
                data: [
                  {
                    id: "ev-past",
                    slug: "past-show",
                    title: "Past Show",
                    category: "Music",
                    venue: "KICC",
                    starts_at: pastIso,
                    ends_at: pastIso,
                    ticket_tiers: [],
                  },
                  {
                    id: "ev-live",
                    slug: "live-show",
                    title: "Live Show",
                    category: "Music",
                    venue: "Carnivore",
                    starts_at: futureIso,
                    ticket_tiers: [],
                  },
                ],
                error: null,
              }),
          };
          return chain;
        },
      },
    }));

    const { getPublishedEvents } = await import("@/lib/events-data");
    const activeOnly = await getPublishedEvents();
    expect(activeOnly.source).toBe("supabase");
    expect(activeOnly.events.map((e) => e.id)).toEqual(["ev-live"]);

    const withPast = await getPublishedEvents({ includePast: true });
    expect(withPast.events.map((e) => e.id)).toEqual(["ev-past", "ev-live"]);
  });
});
