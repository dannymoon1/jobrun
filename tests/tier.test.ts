import { describe, expect, it } from "vitest";
import { effectiveTier, tierAtLeast } from "@/lib/access/tier";

const now = new Date("2026-12-11T12:00:00Z");
const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
const sub = (tier: "PLUS" | "PRO", status: string, end: number) => ({ status, currentPeriodEnd: days(end), plan: { tier } });
const pass = (tier: "PLUS" | "PRO", start: number, end: number) => ({ startsAt: days(start), endsAt: days(end), plan: { tier } });

describe("effectiveTier", () => {
  it("is FREE with nothing paid", () => {
    expect(effectiveTier([], [], now)).toBe("FREE");
  });
  it("uses a live subscription", () => {
    expect(effectiveTier([sub("PLUS", "ACTIVE", 5)], [], now)).toBe("PLUS");
  });
  it("keeps access for a cancelled-at-period-end (non-renewing) sub until the period ends", () => {
    expect(effectiveTier([sub("PRO", "NON_RENEWING", 1)], [], now)).toBe("PRO");
    expect(effectiveTier([sub("PRO", "NON_RENEWING", -1)], [], now)).toBe("FREE");
  });
  it("ignores expired or cancelled subscriptions", () => {
    expect(effectiveTier([sub("PRO", "ACTIVE", -1)], [], now)).toBe("FREE");
    expect(effectiveTier([sub("PRO", "CANCELLED", 10)], [], now)).toBe("FREE");
    expect(effectiveTier([sub("PRO", "EXPIRED", 10)], [], now)).toBe("FREE");
  });
  it("uses a current 30-day pass, not a future or past one", () => {
    expect(effectiveTier([], [pass("PLUS", -3, 27)], now)).toBe("PLUS");
    expect(effectiveTier([], [pass("PLUS", 2, 32)], now)).toBe("FREE");
    expect(effectiveTier([], [pass("PLUS", -31, -1)], now)).toBe("FREE");
  });
  it("takes the highest of everything live", () => {
    expect(effectiveTier([sub("PLUS", "ACTIVE", 5)], [pass("PRO", -1, 29)], now)).toBe("PRO");
  });
  it("compares tiers", () => {
    expect(tierAtLeast("PRO", "PLUS")).toBe(true);
    expect(tierAtLeast("PLUS", "PRO")).toBe(false);
    expect(tierAtLeast("FREE", "FREE")).toBe(true);
  });
});
