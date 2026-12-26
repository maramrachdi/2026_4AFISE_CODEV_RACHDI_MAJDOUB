/**
 * Display formatting for the HUD and debrief — `docs/ARCHITECTURE.md` §6–7.
 *
 * Presentation only: every number is read from a domain snapshot or score and
 * formatted here. Nothing is derived, clamped or recomputed — the domain owns
 * all score and economy rules.
 */

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Credit amount with a thousands separator: `12000` → `12,000`, `-800` → `-800`. */
export function formatCredits(value: number): string {
  const rounded = Math.round(value) || 0;
  const sign = rounded < 0 ? "-" : "";
  return `${sign}${groupThousands(String(Math.abs(rounded)))}`;
}

/** Signed credit amount: `+1,675`, `-800`, `0`. */
export function formatSignedCredits(value: number): string {
  const rounded = Math.round(value) || 0;
  return `${rounded > 0 ? "+" : ""}${formatCredits(rounded)}`;
}

/** Signed integer delta: `+2`, `-5`, `0`. */
export function formatSignedInteger(value: number): string {
  const rounded = Math.round(value) || 0;
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

/** Score with the domain's two-decimal rounding: `74.5` → `74.50`. */
export function formatScore(value: number): string {
  return (value || 0).toFixed(2);
}
