import {
  generateTicketId,
  hashTicket,
  verifyTicket,
  encodeQrPayload,
  parseQrPayload,
} from "../src/lib/tickets";

describe("tickets", () => {
  test("generateTicketId returns a TKT- prefixed string", () => {
    const id = generateTicketId();
    expect(id).toMatch(/^TKT-[A-F0-9]{12}$/);
  });

  test("hashTicket produces consistent hashes", () => {
    const id = "TKT-ABCDEF123456";
    expect(hashTicket(id)).toBe(hashTicket(id));
  });

  test("verifyTicket returns true for valid pair", () => {
    const id = generateTicketId();
    const hash = hashTicket(id);
    expect(verifyTicket(id, hash)).toBe(true);
  });

  test("verifyTicket returns false for tampered hash", () => {
    const id = generateTicketId();
    expect(verifyTicket(id, "invalid-hash")).toBe(false);
    expect(verifyTicket(id, "0".repeat(64))).toBe(false);
  });

  test("encodeQrPayload and parseQrPayload roundtrip JSON and plain codes", () => {
    const id = "TKT-123456ABCDEF";
    const hash = hashTicket(id);
    const encoded = encodeQrPayload(id, hash);
    expect(parseQrPayload(encoded)).toEqual({ code: id, hash });
    expect(parseQrPayload("tkt-123456abcdef")).toEqual({ code: id });
  });
});
