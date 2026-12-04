import {
  verifyAdminKey,
  createAdminGateToken,
  verifyAdminGateToken,
} from "../src/lib/admin-gate";

describe("Stealth Admin Gate", () => {
  const prevKey = process.env.ADMIN_ACCESS_KEY;

  beforeAll(() => {
    process.env.ADMIN_ACCESS_KEY = "a".repeat(64);
  });

  afterAll(() => {
    process.env.ADMIN_ACCESS_KEY = prevKey;
  });

  test("verifyAdminKey validates exact key and rejects wrong keys", () => {
    expect(verifyAdminKey("a".repeat(64))).toBe(true);
    expect(verifyAdminKey("b".repeat(64))).toBe(false);
    expect(verifyAdminKey("short")).toBe(false);
  });

  test("createAdminGateToken and verifyAdminGateToken roundtrip", () => {
    const token = createAdminGateToken(300);
    expect(verifyAdminGateToken(token)).toBe(true);
    expect(verifyAdminGateToken(token + "tamper")).toBe(false);
    expect(verifyAdminGateToken("1000.deadbeef")).toBe(false);
  });
});
