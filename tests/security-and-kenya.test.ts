import {
  sanitizeUrl,
  formatKenyanDateTime,
  fromKenyanDateTimeLocal,
  toKenyanDateTimeLocal,
} from "../src/lib/sanitize";
import { checkRateLimit } from "../src/lib/rate-limit";
import { matchesDateWindow, KENYAN_COUNTIES } from "../src/lib/events-data";

describe("Security & Kenyan Market Helpers", () => {
  test("sanitizeUrl allows safe https/http/relative URLs and blocks XSS/CSS injection", () => {
    expect(sanitizeUrl("https://cdn.ticketprom.co.ke/poster.jpg")).toBe(
      "https://cdn.ticketprom.co.ke/poster.jpg"
    );
    expect(sanitizeUrl("/icons/icon-192.png")).toBe("/icons/icon-192.png");
    expect(sanitizeUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeUrl("https://evil.com/x.jpg') ; background:red")).toBeNull();
    expect(sanitizeUrl("//evil.com/protocol-relative")).toBeNull();
  });

  test("checkRateLimit enforces sliding window limits", () => {
    const key = `test-key-${Date.now()}`;
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 10_000).allowed).toBe(true);
    const third = checkRateLimit(key, 2, 10_000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  test("formatKenyanDateTime formats in Africa/Nairobi EAT", () => {
    const out = formatKenyanDateTime("2026-12-26T14:00:00+03:00");
    expect(out).toContain("EAT");
    expect(out).toContain("2026");
  });

  test("datetime-local values round-trip in Nairobi time without shifting", () => {
    const iso = fromKenyanDateTimeLocal("2026-12-17T16:00");
    expect(iso).toBe("2026-12-17T13:00:00.000Z");
    expect(toKenyanDateTimeLocal(iso)).toBe("2026-12-17T16:00");
    expect(formatKenyanDateTime(iso)).toContain("4:00");
  });

  test("KENYAN_COUNTIES and matchesDateWindow work cleanly", () => {
    expect(KENYAN_COUNTIES).toContain("Nairobi");
    expect(KENYAN_COUNTIES).toContain("Mombasa");
    expect(matchesDateWindow(new Date().toISOString(), "today")).toBe(true);
    expect(matchesDateWindow("2027-02-12T08:30:00+03:00", "all")).toBe(true);
  });
});
