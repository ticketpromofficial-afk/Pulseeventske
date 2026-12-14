import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import fs from "fs";
import path from "path";

import {
  validateEmail,
  validateHttpUrl,
  validatePassword,
  validatePersonName,
  validatePhone,
} from "../src/lib/form-validation";
import { DEFAULT_CMS } from "../src/lib/cms";
import { generateEventDraftWithAI } from "../src/lib/ai";

describe("Smart form validation & label cleanup", () => {
  it("validates Kenyan phone numbers and optional international WhatsApp format", () => {
    expect(validatePhone("0712 345 678").valid).toBe(true);
    expect(validatePhone("0110123456").normalized).toBe("254110123456");
    expect(validatePhone("+254712345678").normalized).toBe("254712345678");
    expect(validatePhone("12345").valid).toBe(false);
    expect(validatePhone("abc1234567").valid).toBe(false);
    expect(validatePhone("+13252024009", { allowInternational: true }).normalized).toBe("13252024009");
  });

  it("validates names, emails, URLs, and passwords strictly", () => {
    expect(validatePersonName("Amina Ochieng").valid).toBe(true);
    expect(validatePersonName("0712345678").valid).toBe(false);
    expect(validatePersonName("https://evil.com").valid).toBe(false);

    expect(validateEmail("organizer@ticketprom.co.ke").valid).toBe(true);
    expect(validateEmail("bad-email").valid).toBe(false);
    expect(validateEmail("user @domain.com").valid).toBe(false);

    expect(validateHttpUrl("https://drive.google.com/deck").valid).toBe(true);
    expect(validateHttpUrl("ftp://invalid.com").valid).toBe(false);

    expect(validatePassword("secret123").valid).toBe(true);
    expect(validatePassword("short").valid).toBe(false);
  });

  it("removes +254 700 000 000, links WhatsApp +13252024009, elevates copy & fixes auth button fills", () => {
    expect(DEFAULT_CMS.about.contactPhone).toBe("");
    const waSocial = DEFAULT_CMS.footer.socials.find((s) => s.label === "WA");
    expect(waSocial?.url).toBe("https://wa.me/13252024009");
    expect(DEFAULT_CMS.hero.subtitle).not.toContain("Skip the queues.");
    expect(DEFAULT_CMS.hero.subtitle).not.toContain("—");
    expect(DEFAULT_CMS.hero.subtitle).not.toContain(",");

    const pulseSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/PulseExactApp.tsx"),
      "utf8"
    );
    expect(pulseSrc).toContain("View More");
    expect(pulseSrc).not.toContain("(10 Per Page)");

    const loginSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(site)/login/page.tsx"),
      "utf8"
    );
    expect(loginSrc).not.toContain("bg-[var(--btn-bg)]");
    expect(loginSrc).toContain("kenya-flag-selected");
    expect(loginSrc).toContain("kenya-flag-btn");

    const checkoutSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/events/EventCheckoutClient.tsx"),
      "utf8"
    );
    expect(checkoutSrc).not.toContain("or 0110 123 456");
    expect(checkoutSrc).not.toContain("QR + PDF copy");
    expect(checkoutSrc).not.toContain("Lipa na M-Pesa");
    expect(checkoutSrc).not.toContain("Exact M-Pesa Charge");
    expect(checkoutSrc).not.toContain("Early-Bird / Door Price Savings");
    expect(checkoutSrc).not.toContain("line-through");

    const cardSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/events/EventCard.tsx"),
      "utf8"
    );
    expect(cardSrc).not.toContain("line-through");
    expect(checkoutSrc).toContain("(optional)");
    expect(checkoutSrc).toContain("useState<Record<string, number>>({})");
    expect(checkoutSrc).toContain("/brands/mpesa.svg");
    expect(checkoutSrc).toContain("/brands/visa.svg");
    expect(checkoutSrc).toContain("/brands/mastercard.svg");
    expect(checkoutSrc).toContain("/brands/paypal.svg");

    for (const logo of ["mpesa.svg", "visa.svg", "mastercard.svg", "paypal.svg"]) {
      const svgPath = path.resolve(process.cwd(), "public/brands", logo);
      expect(fs.existsSync(svgPath)).toBe(true);
      expect(fs.readFileSync(svgPath, "utf8")).toContain("<svg");
    }
  });
});

describe("AI prompt-to-full-event generator", () => {
  it("generates complete event metadata, schedule, venue, and KES pricing tiers from a prompt", async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevGoogle = process.env.GOOGLE_API_KEY;
    const prevOpenAI = process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
    delete process.env.OPENAI_API_KEY;

    try {
      const draft = await generateEventDraftWithAI({
        prompt:
          "Afrohouse sunset rooftop party at K1 Klubhouse in Nairobi next Saturday, Early Bird 1500, VIP 3500",
      });

      expect(draft.title.length).toBeGreaterThan(3);
      expect(draft.slug).toMatch(/^[a-z0-9-]+$/);
      expect(draft.county).toBe("Nairobi");
      expect(draft.venue.toLowerCase()).toContain("k1 klubhouse");
      expect(draft.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
      expect(draft.endsAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
      expect(draft.suggestedTiers.length).toBeGreaterThanOrEqual(2);
      expect(draft.suggestedTiers[0].price_kes).toBe(1500);
    } finally {
      if (prevGemini) process.env.GEMINI_API_KEY = prevGemini;
      if (prevGoogle) process.env.GOOGLE_API_KEY = prevGoogle;
      if (prevOpenAI) process.env.OPENAI_API_KEY = prevOpenAI;
    }
  });
});

describe("Expanded admin controls API", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it("blocks self-deletion & last-admin deletion, while allowing deletion of regular users", async () => {
    const deleteUserMock = vi.fn().mockResolvedValue({ error: null });
    const deleteEqMock = vi.fn().mockResolvedValue({ error: null });

    vi.doMock("../src/lib/auth", () => ({
      logAudit: vi.fn().mockResolvedValue(undefined),
      requireRole: vi.fn().mockResolvedValue({
        auth: { user: { id: "admin-1", email: "admin@ticketprom.co.ke" } },
      }),
    }));

    vi.doMock("../src/lib/supabase/admin", () => ({
      supabaseAdmin: {
        auth: {
          admin: {
            deleteUser: deleteUserMock,
            updateUserById: vi.fn().mockResolvedValue({ error: null }),
          },
        },
        from: (table: string) => {
          if (table === "profiles") {
            return {
              select: () => ({
                eq: (col: string, val: unknown) => {
                  if (col === "role") {
                    return {
                      eq: () => Promise.resolve({ data: [{ id: "admin-1" }] }),
                    };
                  }
                  return {
                    maybeSingle: () =>
                      Promise.resolve({
                        data:
                          val === "user-2"
                            ? { id: "user-2", email: "fan@example.com", role: "buyer" }
                            : { id: "admin-last", email: "only@ticketprom.co.ke", role: "admin" },
                      }),
                  };
                },
              }),
              delete: () => ({
                eq: deleteEqMock,
              }),
            };
          }
          return {};
        },
      },
    }));

    const { DELETE } = await import("../src/app/api/admin/users/route");

    const selfReq = new NextRequest("http://localhost/api/admin/users?id=admin-1", {
      method: "DELETE",
    });
    expect((await DELETE(selfReq)).status).toBe(400);

    const lastAdminReq = new NextRequest("http://localhost/api/admin/users?id=admin-last", {
      method: "DELETE",
    });
    expect((await DELETE(lastAdminReq)).status).toBe(400);

    const validReq = new NextRequest("http://localhost/api/admin/users?id=user-2", {
      method: "DELETE",
    });
    const res = await DELETE(validReq);
    expect(res.status).toBe(200);
    expect(deleteUserMock).toHaveBeenCalledWith("user-2");
    expect(deleteEqMock).toHaveBeenCalledWith("id", "user-2");
  });

  it("supports deleting audit logs and prevents deleting active paid orders", async () => {
    const deleteAuditEqMock = vi.fn().mockResolvedValue({ error: null });

    vi.doMock("../src/lib/auth", () => ({
      logAudit: vi.fn().mockResolvedValue(undefined),
      requireRole: vi.fn().mockResolvedValue({
        auth: { user: { id: "admin-1", email: "admin@ticketprom.co.ke" } },
      }),
    }));

    vi.doMock("../src/lib/supabase/admin", () => ({
      supabaseAdmin: {
        from: (table: string) => {
          if (table === "audit_logs") {
            return {
              delete: () => ({
                eq: deleteAuditEqMock,
              }),
            };
          }
          if (table === "orders") {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: () =>
                    Promise.resolve({
                      data: { id: "ord-paid", status: "paid", phone: "254712345678", amount_kes: 2000 },
                    }),
                }),
              }),
              delete: () => ({
                eq: vi.fn().mockResolvedValue({ error: null }),
              }),
            };
          }
          return {};
        },
      },
    }));

    const { DELETE: deleteAudit } = await import("../src/app/api/admin/audit/route");
    const auditRes = await deleteAudit(
      new NextRequest("http://localhost/api/admin/audit?table=audit&id=log-99", {
        method: "DELETE",
      })
    );
    expect(auditRes.status).toBe(200);
    expect(deleteAuditEqMock).toHaveBeenCalledWith("id", "log-99");

    const { DELETE: deleteOrder } = await import("../src/app/api/admin/orders/route");
    const paidOrderRes = await deleteOrder(
      new NextRequest("http://localhost/api/admin/orders?id=ord-paid", {
        method: "DELETE",
      })
    );
    expect(paidOrderRes.status).toBe(400);
  });
});
