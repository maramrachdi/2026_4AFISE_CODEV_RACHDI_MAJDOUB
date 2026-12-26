import { describe, expect, it } from "vitest";
import { DEFAULT_SEED, parseSeedParam } from "@/ui/seed";

describe("seed query parameter", () => {
  it("falls back to the default seed when the parameter is absent or invalid", () => {
    expect(parseSeedParam(undefined)).toBe(DEFAULT_SEED);
    expect(parseSeedParam("")).toBe(DEFAULT_SEED);
    expect(parseSeedParam("abc")).toBe(DEFAULT_SEED);
    expect(parseSeedParam("0")).toBe(DEFAULT_SEED);
    expect(parseSeedParam("-5")).toBe(DEFAULT_SEED);
    expect(parseSeedParam("1e3")).toBe(DEFAULT_SEED);
    expect(parseSeedParam("12.5")).toBe(DEFAULT_SEED);
    expect(parseSeedParam(" 169")).toBe(DEFAULT_SEED);
    expect(parseSeedParam("1234567890")).toBe(DEFAULT_SEED);
  });

  it("accepts a positive integer seed", () => {
    expect(DEFAULT_SEED).toBe(2026);
    expect(parseSeedParam("169")).toBe(169);
    expect(parseSeedParam("2026")).toBe(2026);
    expect(parseSeedParam("999999999")).toBe(999999999);
  });

  it("uses the first value when the query parameter is repeated", () => {
    expect(parseSeedParam(["169", "51"])).toBe(169);
    expect(parseSeedParam(["nope", "51"])).toBe(DEFAULT_SEED);
  });
});
