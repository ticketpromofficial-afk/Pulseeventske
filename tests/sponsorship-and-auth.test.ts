import { validateOrganizerSignup } from "../src/lib/organizer-auth";
import { validateSponsorshipPayload, SPONSORSHIP_CATEGORIES } from "../src/lib/sponsorships";
import { DEFAULT_CMS, DEFAULT_PARTNERS } from "../src/lib/cms";

describe("Organizer Signup & Sponsorship Workflows", () => {
  test("validateOrganizerSignup normalizes Kenyan phone and validates password", () => {
    const valid = validateOrganizerSignup({
      fullName: "Wanjiku Kamau",
      organizationName: "Savanna Live",
      email: "EVENTS@SAVANNA.CO.KE",
      phone: "0712 345 678",
      password: "StrongPassword123",
    });

    expect(valid.valid).toBe(true);
    expect(valid.data?.email).toBe("events@savanna.co.ke");
    expect(valid.data?.phone).toBe("254712345678");
    expect(valid.data?.organizationName).toBe("Savanna Live");

    const weak = validateOrganizerSignup({
      fullName: "Test",
      email: "test@example.com",
      phone: "0712345678",
      password: "123",
    });
    expect(weak.valid).toBe(false);
  });

  test("validateSponsorshipPayload validates Kenyan phone, attendance, and blocks XSS deckUrl", () => {
    const ok = validateSponsorshipPayload({
      eventTitle: "Coastline Afrohouse",
      category: "Music",
      county: "Mombasa",
      venue: "Mama Ngina Waterfront",
      expectedAttendance: 800,
      targetAmountKes: 500000,
      preferredCategories: ["Beverage & Hospitality"],
      contactName: "Brian Ochieng",
      contactPhone: "0722111222",
      contactEmail: "brian@coastline.co.ke",
      pitch: "Two-day beachfront music showcase with stage branding.",
      deckUrl: "https://drive.google.com/file/d/deck",
    });

    expect(ok.valid).toBe(true);
    expect(ok.data?.contact_phone).toBe("254722111222");
    expect(ok.data?.deck_url).toBe("https://drive.google.com/file/d/deck");

    const badUrl = validateSponsorshipPayload({
      eventTitle: "Coastline Afrohouse",
      venue: "Mombasa",
      expectedAttendance: 200,
      targetAmountKes: 100000,
      contactName: "Brian",
      contactPhone: "0722111222",
      contactEmail: "brian@coastline.co.ke",
      pitch: "Pitch text",
      deckUrl: "javascript:alert(1)",
    });

    expect(badUrl.valid).toBe(false);
    expect(SPONSORSHIP_CATEGORIES.length).toBeGreaterThanOrEqual(4);
  });

  test("DEFAULT_CMS is branded to TicketProm with real partner brands", () => {
    expect(DEFAULT_CMS.footer.brandName).toBe("TicketProm");
    expect(DEFAULT_CMS.about.heading).toContain("TicketProm");
    expect(DEFAULT_CMS.sponsorship.heading).toContain("sponsor");
    expect(DEFAULT_PARTNERS.some((p) => p.name === "Safaricom")).toBe(true);
    expect(DEFAULT_PARTNERS.some((p) => p.name === "Tusker")).toBe(true);
    expect(DEFAULT_PARTNERS.some((p) => p.name === "Coca-Cola")).toBe(true);
  });
});
