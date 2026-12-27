import { describe, test, expect } from "vitest";
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";
import { DEFAULT_PARTNERS } from "../src/lib/cms";
import { VERIFIED_KENYA_EVENTS, LEGACY_DEMO_SLUGS } from "../src/lib/verified-kenya-events";
import { mapDbEvent } from "../src/lib/events-data";

describe("Kenyan Flag Buttons, Verified Kenya Events & 16 Sponsors", () => {
  test("DEFAULT_PARTNERS includes 16 active brand sponsors with genuine logo assets on disk", () => {
    expect(DEFAULT_PARTNERS).toHaveLength(16);
    const ids = DEFAULT_PARTNERS.map((p) => p.id);
    expect(new Set(ids).size).toBe(16);

    const partnerLogosSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/home/PartnerLogos.tsx"),
      "utf8"
    );

    const expectedAssets: Record<string, string> = {
      equity: "equity.png",
      kenyaairways: "kenyaairways.svg",
      eabl: "eabl.png",
      chickeninn: "chickeninn.png",
      bolt: "bolt.svg",
      ncba: "ncba.png",
    };

    for (const [brand, file] of Object.entries(expectedAssets)) {
      expect(ids).toContain(brand);
      expect(partnerLogosSrc).toContain(`/brands/${file}`);
      const assetPath = path.resolve(process.cwd(), "public/brands", file);
      expect(fs.existsSync(assetPath)).toBe(true);
      const buf = fs.readFileSync(assetPath);
      expect(buf.length).toBeGreaterThan(1000);
      if (file.endsWith(".svg")) {
        const text = buf.toString("utf8");
        expect(text).toContain("<svg");
        expect(text).toContain("<path");
      } else {
        // Verify PNG magic signature
        expect(buf.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      }
    }
  });

  test("verified listings have unique IDs and TicketProm tiers without external registration links", () => {
    expect(VERIFIED_KENYA_EVENTS.length).toBeGreaterThanOrEqual(10);
    const slugs = new Set<string>();
    const ids = new Set<string>();

    for (const ev of VERIFIED_KENYA_EVENTS) {
      expect(ev.title.length).toBeGreaterThan(5);
      expect(ev.title.length).toBeLessThanOrEqual(80);
      expect(LEGACY_DEMO_SLUGS).not.toContain(ev.slug);
      expect(slugs.has(ev.slug)).toBe(false);
      expect(ids.has(ev.id)).toBe(false);
      slugs.add(ev.slug);
      ids.add(ev.id);

      const startTime = new Date(ev.starts_at).getTime();
      expect(startTime).toBeGreaterThanOrEqual(new Date("2026-12-20T00:00:00+03:00").getTime());
      expect(startTime).toBeLessThanOrEqual(new Date("2027-03-31T23:59:59+03:00").getTime());
      expect(ev.poster_url).toMatch(/^(https:\/\/\S+|\/posters\/[^/]+\.svg)$/);
      expect(ev.description).not.toMatch(/ticketsasa|eventbrite|tikiti|kunafom/i);
      expect(ev).not.toHaveProperty("external_registration_url");
      expect(ev.tiers.length).toBeGreaterThan(0);
      expect(ev.organizer_verified).toBe(false);
      for (const t of ev.tiers) {
        expect(t.capacity).toBeGreaterThan(0);
        expect(t.price_kes).toBeGreaterThanOrEqual(0);
        expect(t.compare_at_price_kes).toBeNull();
      }
    }

    const additions = VERIFIED_KENYA_EVENTS.filter((event) =>
      event.id.startsWith("e3000001-")
    );
    expect(additions).toHaveLength(20);
    expect(additions.every((event) => event.tiers.length > 0)).toBe(true);
    for (const event of additions) {
      const startTime = new Date(event.starts_at).getTime();
      expect(startTime).toBeGreaterThanOrEqual(
        new Date("2026-12-26T00:00:00+03:00").getTime()
      );
      expect(startTime).toBeLessThanOrEqual(
        new Date("2027-03-31T23:59:59+03:00").getTime()
      );
      expect(event.description).not.toMatch(/https?:\/\/|ticketsasa|eventbrite|tikiti|kunafom/i);
      if (event.poster_url.startsWith("/posters/")) {
        expect(
          fs.existsSync(path.resolve(process.cwd(), "public", event.poster_url.slice(1)))
        ).toBe(true);
      }
    }

    const migration = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/026_ticketprom_upcoming_events.sql"),
      "utf8"
    );
    expect(migration).not.toMatch(/https?:\/\//i);
    const eventValues = migration.split("insert into events")[0];
    const tierValues = migration.split("with upcoming_tiers")[1] || "";
    expect((eventValues.match(/^\s{4}\('/gm) || [])).toHaveLength(20);
    expect((tierValues.match(/^\s{4}\('/gm) || [])).toHaveLength(21);
    for (const event of additions) {
      expect(migration).toContain(`'${event.slug}'`);
    }

    const posterMigration = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/027_upcoming_event_posters.sql"),
      "utf8"
    );
    for (const event of additions) {
      expect(posterMigration).toContain(`'${event.slug}'`);
      expect(posterMigration).toContain(`'${event.poster_url}'`);
    }
  });

  test("imported listing prices are configured in KES and event data has no external registration URLs", () => {
    const bag = VERIFIED_KENYA_EVENTS.find(
      (event) => event.slug === "the-bag-christmas-special-2026"
    );
    const safari = VERIFIED_KENYA_EVENTS.find(
      (event) => event.slug === "amboseli-crossover-2026"
    );
    const familyFlani = VERIFIED_KENYA_EVENTS.find(
      (event) => event.slug === "family-flani-experience-cocktail-party-2026"
    );
    const beirut = VERIFIED_KENYA_EVENTS.find(
      (event) => event.slug === "beirut-after-dark-2026"
    );
    expect(bag?.tiers.map((tier) => tier.price_kes)).toEqual([4500, 50000]);
    expect(safari?.tiers[0].price_kes).toBe(39500);
    expect(familyFlani?.tiers[0].price_kes).toBe(1500);
    expect(beirut?.tiers[0].price_kes).toBe(2000);

    const seed = VERIFIED_KENYA_EVENTS[0];
    const mapped = mapDbEvent({
      id: seed.id,
      slug: seed.slug,
      title: seed.title,
      category: seed.category,
      venue: seed.venue,
      starts_at: seed.starts_at,
      poster_url: seed.poster_url,
      event_config: {},
      ticket_tiers: [],
    });

    expect(mapped).not.toHaveProperty("externalRegistrationUrl");
    expect(mapped.tiers.length).toBeGreaterThan(0);

    const legacyListing = mapDbEvent({
      id: "legacy-event",
      slug: "legacy-event",
      title: "Legacy Event",
      category: "Music",
      venue: "Nairobi",
      starts_at: "2027-01-01T18:00:00+03:00",
      description:
        "Live music listed by Ticketsasa. Registration and details: https://ticketsasa.com/events/legacy",
      ticket_tiers: [],
    });
    expect(legacyListing.desc).not.toMatch(/ticketsasa|https?:\/\//i);
  });

  test("POST /api/admin/seed-events enforces admin RBAC", async () => {
    const mod = await import("../src/app/api/admin/seed-events/route");
    const req = new NextRequest("http://localhost:3000/api/admin/seed-events", {
      method: "POST",
    });
    const res = await mod.POST(req);
    expect([401, 403]).toContain(res.status);
  });

  test("globals.css applies Kenyan flag styling to all button classes and selected states", () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/globals.css"),
      "utf8"
    );
    expect(css).toContain("--kenya-flag-fill:");
    expect(css).toContain(".btn.ghost");
    expect(css).toContain(".btn-secondary");
    expect(css).toContain(".kenya-flag-btn");
    expect(css).toContain('button[type="submit"]');
    expect(css).toContain(".pulse-pagination-btn");
    expect(css).toContain('.chip[aria-pressed="true"]');
    expect(css).toContain(".kenya-flag-selected");
    expect(css).toContain('.pulse-nav-links [data-nav-active="true"]');
    expect(css).toContain('.pulse-home .ev button[data-m="1"]');
  });

  test("crawlable favicon, OG preview files, and non-duplicated event metadata exist", () => {
    for (const rel of [
      "public/favicon.ico",
      "public/icon.svg",
      "public/icons/icon-192.png",
      "public/icons/icon-512.png",
      "src/app/icon.tsx",
      "src/app/apple-icon.tsx",
      "src/app/opengraph-image.tsx",
      "src/app/(site)/events/[id]/opengraph-image.tsx",
    ]) {
      expect(fs.existsSync(path.resolve(process.cwd(), rel))).toBe(true);
    }

    const layoutSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/layout.tsx"),
      "utf8"
    );
    expect(layoutSrc).toContain('url: "/favicon.ico"');
    expect(layoutSrc).not.toContain('icon: "data:image/svg+xml');

    const eventPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(site)/events/[id]/page.tsx"),
      "utf8"
    );
    expect(eventPageSrc).toContain("AggregateOffer");
    expect(eventPageSrc).toContain("OnlineEventAttendanceMode");
    expect(eventPageSrc).not.toContain("Tickets & Info | TicketProm");
  });

  test("event poster cards adapt automatically to every uploaded poster aspect ratio without bottom blur", () => {
    const css = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/globals.css"),
      "utf8"
    );
    const pulseHomeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/PulseExactApp.tsx"),
      "utf8"
    );
    const eventCardSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/events/EventCard.tsx"),
      "utf8"
    );

    expect(css).toContain(".pulse-home .ev .art.art-has-poster");
    expect(css).toContain("height: auto;");
    expect(css).toContain(".feat-marquee-media");
    expect(css).toContain("height: 176px;");
    expect(css).toContain(".feat-marquee-poster-img");
    expect(css).not.toContain(".art-poster-blur");
    expect(css).not.toContain(".art-blend");

    expect(pulseHomeSrc).toContain("art-has-poster");
    expect(pulseHomeSrc).toContain("kenya-flag-cover");
    expect(pulseHomeSrc).toContain("art-poster");
    expect(pulseHomeSrc).toContain("feat-marquee-media");
    expect(pulseHomeSrc).toContain("feat-marquee-poster-img");
    expect(pulseHomeSrc).not.toContain("art-poster-blur");
    expect(pulseHomeSrc).not.toContain("art-blend");

    expect(eventCardSrc).toContain("kenya-flag-cover");
    expect(eventCardSrc).toContain("w-full h-auto block");
    expect(eventCardSrc).not.toContain("blur-[18px]");
    expect(eventCardSrc).not.toContain("object-contain");
  });

  test("footers use real colored social SVG icons, homepage caps at 5 events, and /events paginates 10 per page", () => {
    const socialSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/ui/SocialIcons.tsx"),
      "utf8"
    );
    const footerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/ui/Footer.tsx"),
      "utf8"
    );
    const pulseHomeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/PulseExactApp.tsx"),
      "utf8"
    );
    const eventsSectionSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/events/EventsSection.tsx"),
      "utf8"
    );

    expect(socialSrc).toContain("<svg");
    expect(socialSrc).toContain("#25F4EE");
    expect(socialSrc).toContain("#25D366");
    expect(socialSrc).toContain("wa.me");
    expect(footerSrc).toContain("SocialIcons");
    expect(pulseHomeSrc).toContain("SocialIcons");
    expect(pulseHomeSrc).toContain("list.slice(0, 5)");
    expect(pulseHomeSrc).toContain("home-events-cta");
    expect(eventsSectionSrc).toContain("const EVENTS_PER_PAGE = 10");
    expect(eventsSectionSrc).toContain("Next Page");
    expect(eventsSectionSrc).toContain("Previous");
  });

  test("admin overview & dashboard exclude synthetic ADM/SIM receipts and require verified reconciliation", () => {
    const overviewSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/api/admin/overview/route.ts"),
      "utf8"
    );
    const dashboardApiSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/api/dashboard/route.ts"),
      "utf8"
    );
    const reconcileSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/api/admin/orders/[id]/route.ts"),
      "utf8"
    );

    expect(overviewSrc).toContain("isSyntheticReceipt");
    expect(overviewSrc).toContain("sponsorshipRevenueKes");
    expect(dashboardApiSrc).toContain("isSyntheticReceipt");
    expect(dashboardApiSrc).toContain("grossByEvent");
    expect(reconcileSrc).toContain("querySTKPush");
    expect(reconcileSrc).not.toContain("`ADM${Date.now()");
  });

  test("STK fallback helper offers direct Buy Goods payment via Till 4775224", () => {
    const checkoutSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/events/EventCheckoutClient.tsx"),
      "utf8"
    );

    expect(checkoutSrc).toContain('MPESA_TILL_NUMBER = "4775224"');
    expect(checkoutSrc).toContain("Didn’t see the M-Pesa popup?");
    expect(checkoutSrc).toContain("Buy Goods and Services");
    expect(checkoutSrc).toContain("directTillOption");
    expect(checkoutSrc).toContain("Hello TicketProm");
    expect(checkoutSrc).not.toContain("Pulse Events");
    expect(checkoutSrc).toContain("wa.me/13252024009");
  });

  test("home page and event assets use fast preloading, immutable cache headers, and compositor-friendly scroll styles", () => {
    const homeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(site)/page.tsx"),
      "utf8"
    );
    const pulseHomeSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/PulseExactApp.tsx"),
      "utf8"
    );
    const nextCfg = fs.readFileSync(
      path.resolve(process.cwd(), "next.config.mjs"),
      "utf8"
    );
    const swSrc = fs.readFileSync(
      path.resolve(process.cwd(), "public/sw.js"),
      "utf8"
    );
    const css = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/globals.css"),
      "utf8"
    );

    expect(homeSrc).toContain("preload(");
    expect(pulseHomeSrc).toContain('decoding="async"');
    expect(pulseHomeSrc).toContain('fetchpriority="high"');
    expect(nextCfg).toContain("/posters/:path*");
    expect(nextCfg).toContain("immutable");
    expect(swSrc).toContain("isFastImmutableAsset");
    expect(css).toContain("content-visibility: auto");
    expect(css).toContain("translate3d(-50%, 0, 0)");
  });

  test("removes STK Push wording from search metadata and UI, and renders checkout payment processing inside a centered modal", () => {
    const layoutSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/layout.tsx"),
      "utf8"
    );
    const dashboardSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(site)/dashboard/page.tsx"),
      "utf8"
    );
    const myTicketsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/(site)/my-tickets/page.tsx"),
      "utf8"
    );
    const aiSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/ai.ts"),
      "utf8"
    );
    const checkoutSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/events/EventCheckoutClient.tsx"),
      "utf8"
    );

    expect(layoutSrc).not.toMatch(/STK\s*Push/i);
    expect(dashboardSrc).not.toMatch(/STK\s*Push/i);
    expect(myTicketsSrc).not.toMatch(/Sending\s*STK/i);
    expect(aiSrc).not.toMatch(/STK\s*Push/i);
    expect(checkoutSrc).toContain("showPaymentModal");
    expect(checkoutSrc).toContain('role="dialog"');
    expect(checkoutSrc).toContain('aria-modal="true"');
    expect(checkoutSrc).toContain("fixed inset-0 z-50");
    expect(checkoutSrc).toContain("closePaymentModal");
    expect(checkoutSrc).toContain("max-h-[90dvh]");
    expect(checkoutSrc).toContain('aria-label="Close payment window"');
    expect(checkoutSrc).toContain('ev.key === "Escape"');
  });
});
