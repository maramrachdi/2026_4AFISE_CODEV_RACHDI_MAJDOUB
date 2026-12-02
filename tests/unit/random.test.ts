import { describe, expect, it } from "vitest";
import { createRandomSource, DomainError } from "@/domain";

describe("createRandomSource", () => {
  it("replays the exact same sequence for the same seed", () => {
    const first = createRandomSource(2026);
    const second = createRandomSource(2026);

    const sequenceA = Array.from({ length: 8 }, () => first());
    const sequenceB = Array.from({ length: 8 }, () => second());

    expect(sequenceB).toEqual(sequenceA);
  });

  it("produces different sequences for different seeds", () => {
    expect(createRandomSource(1)()).not.toBe(createRandomSource(2)());
  });

  it("always stays within [0, 1)", () => {
    const random = createRandomSource(42);
    const samples = Array.from({ length: 1_000 }, () => random());

    for (const value of samples) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it("rejects non-integer seeds", () => {
    expect(() => createRandomSource(1.5)).toThrow(DomainError);
    expect(() => createRandomSource(Number.NaN)).toThrow(DomainError);
  });
});
