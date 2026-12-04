import { normalizeKenyanPhone } from "../src/lib/mpesa";

describe("normalizeKenyanPhone", () => {
  test("normalizes 07xx and 01xx numbers", () => {
    expect(normalizeKenyanPhone("0712 345 678")).toEqual({
      isValid: true,
      phone: "254712345678",
    });
    expect(normalizeKenyanPhone("0110-123-456")).toEqual({
      isValid: true,
      phone: "254110123456",
    });
  });

  test("normalizes +254 and 254 numbers", () => {
    expect(normalizeKenyanPhone("+254722111222")).toEqual({
      isValid: true,
      phone: "254722111222",
    });
    expect(normalizeKenyanPhone("254701999888")).toEqual({
      isValid: true,
      phone: "254701999888",
    });
  });

  test("rejects invalid numbers", () => {
    expect(normalizeKenyanPhone("0812345678").isValid).toBe(false);
    expect(normalizeKenyanPhone("12345").isValid).toBe(false);
  });
});
