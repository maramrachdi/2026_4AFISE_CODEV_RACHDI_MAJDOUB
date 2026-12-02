import { DomainError } from "./errors";
import type { RandomSource } from "./types";

/**
 * Mulberry32 — small, fast, and platform-stable.
 * The same seed always yields the same sequence, which is what makes a run
 * reproducible for tests and for bug reports.
 */
export function createRandomSource(seed: number): RandomSource {
  if (!Number.isInteger(seed)) {
    throw new DomainError(`seed must be an integer, received ${seed}`);
  }

  let state = seed >>> 0;

  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
