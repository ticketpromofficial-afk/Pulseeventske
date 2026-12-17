import { afterEach, describe, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { buildEventSlug } from "@/lib/events-data";

describe("Phases 2-4: Real Events Authoring, Storage, Multi-Tier Expiry & Readiness", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock("@/lib/supabase/admin");
    vi.doUnmock("@/lib/auth");
    vi.doUnmock("@/lib/mpesa");
    vi.doUnmock("@/lib/waitlist");
    vi.doUnmock("@/lib/notifications");
  });

  test("buildEventSlug normalizes custom slugs and generates unique suffixes when requested", () => {
    expect(buildEventSlug("  Sol Fest Nairobi 2026! ", "Ignored", false)).toBe(
      "sol-fest-nairobi-2026"
    );
    const autoSlug = buildEventSlug(null, "Blankets & Wine Kenya", true);
    expect(autoSlug).toMatch(/^blankets-wine-kenya-[a-z0-9]+$/);
  });

  test("ensureEventPostersBucket auto-creates missing public bucket", async () => {
    vi.resetModules();
    const createBucket = vi.fn(async () => ({ data: { name: "event-posters" }, error: null }));
    vi.doMock("@/lib/supabase/admin", () => ({
      supabaseAdmin: {
        storage: {
          getBucket: vi.fn(async () => ({ data: null, error: { message: "Bucket not found" } })),
          createBucket,
        },
      },
    }));

    const { ensureEventPostersBucket } = await import("@/lib/storage");
    const res = await ensureEventPostersBucket();
    expect(res.ok).toBe(true);
    expect(createBucket).toHaveBeenCalledWith("event-posters", {
      public: true,
      fileSizeLimit: 25 * 1024 * 1024,
    });
  });

  test("POST /api/admin/events rejects duplicate custom slugs with 409", async () => {
    vi.resetModules();
    vi.doMock("@/lib/auth", () => ({
      requireRole: async () => ({
        auth: {
          user: { id: "admin-1", email: "admin@ticketprom.co.ke" },
          profile: { role: "admin" },
        },
      }),
      logAudit: async () => {},
    }));
    vi.doMock("@/lib/supabase/admin", () => ({
      supabaseAdmin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { id: "existing-ev" }, error: null }),
            }),
          }),
        }),
      },
    }));

    const { POST } = await import("@/app/api/admin/events/route");
    const req = new NextRequest("http://localhost:3000/api/admin/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Sol Fest 2026",
        slug: "sol-fest-2026",
        category: "Music",
        venue: "Uhuru Gardens",
        starts_at: "2026-12-20T16:00:00+03:00",
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(409);
  });

  test("PATCH /api/admin/events/[id] allows admins to republish cancelled events", async () => {
    vi.resetModules();
    const existing = {
      id: "sol-fest",
      organizer_id: null,
      status: "cancelled",
      event_config: {},
      title: "Sol Fest Nairobi 2026",
      slug: "sol-fest-nairobi-2026",
    };

    vi.doMock("@/lib/auth", () => ({
      requireRole: async () => ({
        auth: {
          user: { id: "admin-1", email: "admin@ticketprom.co.ke" },
          profile: { role: "admin" },
        },
      }),
      logAudit: async () => {},
    }));
    vi.doMock("@/lib/waitlist", () => ({
      dispatchWaitlistAlerts: async () => ({ notifiedCount: 0, checkedEvents: 0 }),
    }));
    vi.doMock("@/lib/notifications", () => ({
      sendEventStatusEmail: async () => ({ sent: true }),
    }));
    vi.doMock("@/lib/supabase/admin", () => ({
      supabaseAdmin: {
        from: (table: string) => {
          if (table === "events") {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: existing, error: null }),
                }),
              }),
              update: (fields: Record<string, unknown>) => ({
                eq: () => ({
                  select: () => ({
                    single: async () => ({
                      data: { ...existing, ...fields },
                      error: null,
                    }),
                  }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
          };
        },
      },
    }));

    const { PATCH } = await import("@/app/api/admin/events/[id]/route");
    const req = new NextRequest("http://localhost:3000/api/admin/events/sol-fest", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "published" }),
    });
    const res = await PATCH(req, {
      params: Promise.resolve({ id: "sol-fest" }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).event.status).toBe("published");

    const invalidReq = new NextRequest(
      "http://localhost:3000/api/admin/events/sol-fest",
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "unlisted" }),
      }
    );
    const invalidRes = await PATCH(invalidReq, {
      params: Promise.resolve({ id: "sol-fest" }),
    });
    expect(invalidRes.status).toBe(400);
  });

  test("PATCH /api/admin/orders/[id] action=expire releases multi-tier order_items reservations", async () => {
    vi.resetModules();
    const rpcMock = vi.fn(async () => ({ data: null, error: null }));

    vi.doMock("@/lib/auth", () => ({
      requireRole: async () => ({
        auth: {
          user: { id: "admin-1", email: "admin@ticketprom.co.ke" },
          profile: { role: "admin" },
        },
      }),
      logAudit: async () => {},
    }));
    vi.doMock("@/lib/waitlist", () => ({
      dispatchWaitlistAlerts: async () => ({ notifiedCount: 0, checkedEvents: 0 }),
    }));
    vi.doMock("@/lib/supabase/admin", () => ({
      supabaseAdmin: {
        rpc: rpcMock,
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "ord-multi-1",
                  event_id: "ev-1",
                  tier_id: "tier-1",
                  quantity: 3,
                  order_type: "ticket",
                  status: "pending",
                },
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: async () => ({ error: null }),
          }),
        }),
      },
    }));

    const { PATCH } = await import("@/app/api/admin/orders/[id]/route");
    const req = new NextRequest("http://localhost:3000/api/admin/orders/ord-multi-1", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "expire" }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: "ord-multi-1" }) });
    expect(res.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith("release_order_items_reservation", {
      p_order_id: "ord-multi-1",
    });
  });

  test("GET /api/health reports database, storage bucket, and notification readiness flags", async () => {
    vi.resetModules();
    vi.doMock("@/lib/supabase/admin", () => ({
      supabaseAdmin: {
        from: () => ({
          select: () => ({
            eq: async () => ({ count: 2, error: null }),
          }),
        }),
        storage: {
          getBucket: async () => ({ data: { id: "event-posters" }, error: null }),
        },
      },
    }));
    vi.doMock("@/lib/mpesa", () => ({
      getMpesaConfigStatus: () => ({
        configured: true,
        env: "production",
        transactionType: "CustomerBuyGoodsOnline",
        shortcodeSet: true,
        storeNumberSet: true,
        callbackUrlSet: true,
        callbackAuthConfigured: true,
      }),
    }));

    const { GET } = await import("@/app/api/health/route");
    const res = await GET();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.database).toBe("ok");
    expect(json.storageBucketReady).toBe(true);
    expect(json.publishedEventsCount).toBe(2);
    expect(typeof json.smsConfigured).toBe("boolean");
    expect(typeof json.emailConfigured).toBe("boolean");
    expect(typeof json.cronSecretConfigured).toBe("boolean");
  });
});
