import { describe, expect, it } from "vitest";
import { clamp, DomainError, weightedScore, type ScoreBreakdown } from "@/domain";

function valueOf(breakdown: ScoreBreakdown, key: string): number {
  const component = breakdown.components.find((item) => item.key === key);
  if (!component) {
    throw new Error(`missing score component: ${key}`);
  }
  return component.value;
}

describe("clamp", () => {
  it("keeps values inside the range", () => {
    expect(clamp(42)).toBe(42);
    expect(clamp(-10)).toBe(0);
    expect(clamp(140)).toBe(100);
  });

  it("supports custom bounds", () => {
    expect(clamp(-5, -10, 10)).toBe(-5);
    expect(clamp(50, -10, 10)).toBe(10);
  });

  it("rejects non-finite values and inverted ranges", () => {
    expect(() => clamp(Number.POSITIVE_INFINITY)).toThrow(DomainError);
    expect(() => clamp(5, 10, 0)).toThrow(DomainError);
  });
});

describe("weightedScore", () => {
  it("computes a weighted average of the components", () => {
    const breakdown = weightedScore([
      { key: "service", value: 80, weight: 0.5 },
      { key: "finances", value: 60, weight: 0.3 },
      { key: "quality", value: 90, weight: 0.2 },
    ]);

    // (80*0.5 + 60*0.3 + 90*0.2) / 1 = 76
    expect(breakdown.total).toBe(76);
    expect(valueOf(breakdown, "service")).toBe(80);
  });

  it("normalizes weights that do not sum to one", () => {
    const breakdown = weightedScore([
      { key: "a", value: 100, weight: 3 },
      { key: "b", value: 0, weight: 1 },
    ]);

    expect(breakdown.total).toBe(75);
  });

  it("clamps component values before weighting", () => {
    const breakdown = weightedScore([
      { key: "high", value: 150, weight: 1 },
      { key: "low", value: -50, weight: 1 },
    ]);

    expect(valueOf(breakdown, "high")).toBe(100);
    expect(valueOf(breakdown, "low")).toBe(0);
    expect(breakdown.total).toBe(50);
  });

  it("rounds the total to two decimals", () => {
    const breakdown = weightedScore([{ key: "third", value: 100 / 3, weight: 1 }]);

    expect(breakdown.total).toBe(33.33);
  });

  it("rejects empty, weightless, or invalid component lists", () => {
    expect(() => weightedScore([])).toThrow(DomainError);
    expect(() => weightedScore([{ key: "zero", value: 50, weight: 0 }])).toThrow(DomainError);
    expect(() => weightedScore([{ key: "negative", value: 50, weight: -1 }])).toThrow(DomainError);
    expect(() => weightedScore([{ key: "nan", value: Number.NaN, weight: 1 }])).toThrow(DomainError);
  });
});
