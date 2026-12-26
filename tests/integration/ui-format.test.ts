import { describe, expect, it } from "vitest";
import {
  formatCredits,
  formatScore,
  formatSignedCredits,
  formatSignedInteger,
} from "@/ui/format";

/**
 * HUD/debrief formatters — `docs/ARCHITECTURE.md` §6–7.
 *
 * Presentation only: the formatters read domain numbers and never derive,
 * clamp or recompute a score or economy value.
 */
describe("credit formatting", () => {
  it("groups thousands and keeps the sign outside the separator", () => {
    expect(formatCredits(12000)).toBe("12,000");
    expect(formatCredits(800)).toBe("800");
    expect(formatCredits(0)).toBe("0");
    expect(formatCredits(-800)).toBe("-800");
    expect(formatCredits(999)).toBe("999");
    expect(formatCredits(1000)).toBe("1,000");
    expect(formatCredits(13675)).toBe("13,675");
  });

  it("shows a + sign only for positive signed amounts", () => {
    expect(formatSignedCredits(1675)).toBe("+1,675");
    expect(formatSignedCredits(-1675)).toBe("-1,675");
    expect(formatSignedCredits(-800)).toBe("-800");
    expect(formatSignedCredits(0)).toBe("0");
  });

  it("normalises negative zero to 0", () => {
    expect(formatCredits(-0)).toBe("0");
    expect(formatSignedCredits(-0)).toBe("0");
    expect(formatSignedInteger(-0)).toBe("0");
  });
});

describe("signed delta and score formatting", () => {
  it("shows reputation deltas with an explicit + for gains", () => {
    expect(formatSignedInteger(2)).toBe("+2");
    expect(formatSignedInteger(5)).toBe("+5");
    expect(formatSignedInteger(-5)).toBe("-5");
    expect(formatSignedInteger(0)).toBe("0");
  });

  it("uses the domain two-decimal score rounding", () => {
    expect(formatScore(74.5)).toBe("74.50");
    expect(formatScore(49.5)).toBe("49.50");
    expect(formatScore(0)).toBe("0.00");
    expect(formatScore(100)).toBe("100.00");
    expect(formatScore(69.55)).toBe("69.55");
  });
});
