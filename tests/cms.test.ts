import { DEFAULT_CMS, CMS_KEYS } from "../src/lib/cms";
import { mapDbEvent } from "../src/lib/events-data";

describe("CMS and Event Mapping", () => {
  test("DEFAULT_CMS includes all expected keys", () => {
    for (const key of CMS_KEYS) {
      expect(DEFAULT_CMS[key]).toBeDefined();
    }
    expect(DEFAULT_CMS.promo_packages).toHaveLength(3);
  });

  test("mapDbEvent calculates remaining capacity and sorts tiers by price", () => {
    const mapped = mapDbEvent({
      id: "uuid-1",
      slug: "test-event",
      title: "Test Festival",
      category: "music",
      venue: "Nairobi",
      starts_at: "2026-12-26T10:00:00+03:00",
      ticket_tiers: [
        { id: "t2", name: "VIP", price_kes: 5000, capacity: 50, sold: 10, reserved: 5 },
        { id: "t1", name: "Regular", price_kes: 1500, capacity: 200, sold: 20, reserved: 0 },
      ],
    });

    expect(mapped.cat).toBe("Music");
    expect(mapped.tiers[0].n).toBe("Regular");
    expect(mapped.tiers[0].l).toBe(180);
    expect(mapped.tiers[1].n).toBe("VIP");
    expect(mapped.tiers[1].l).toBe(35);
  });
});
