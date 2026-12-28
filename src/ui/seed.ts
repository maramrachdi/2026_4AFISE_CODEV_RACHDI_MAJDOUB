/**
 * Seed selection for the shell — presentation only, no simulation rule.
 *
 * The mission stays deterministic: the URL only picks which seed is handed to
 * `createCableMission`. Invalid or missing values fall back to the default so
 * the page always renders a playable run.
 */

export const DEFAULT_SEED = 2026;

/** Positive integer up to 9 digits (stays far below `Number.MAX_SAFE_INTEGER`). */
const SEED_PATTERN = /^\d{1,9}$/;

export function parseSeedParam(raw: string | string[] | undefined): number {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || !SEED_PATTERN.test(value)) {
    return DEFAULT_SEED;
  }
  const seed = Number(value);
  return Number.isSafeInteger(seed) && seed > 0 ? seed : DEFAULT_SEED;
}
