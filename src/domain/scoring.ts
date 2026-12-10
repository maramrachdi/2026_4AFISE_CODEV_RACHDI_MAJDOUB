import { DomainError } from "./errors";
import type { ScoreBreakdown, ScoreComponent } from "./types";

export const MIN_SCORE = 0;
export const MAX_SCORE = 100;

export interface ScoreBounds {
  readonly min: number;
  readonly max: number;
}

const DEFAULT_BOUNDS: ScoreBounds = { min: MIN_SCORE, max: MAX_SCORE };

/** Clamp a value into `[min, max]`, rejecting non-finite input loudly. */
export function clamp(value: number, min = MIN_SCORE, max = MAX_SCORE): number {
  if (!Number.isFinite(value)) {
    throw new DomainError(`cannot clamp non-finite value: ${value}`);
  }
  if (min > max) {
    throw new DomainError(`invalid clamp range: ${min} > ${max}`);
  }
  return Math.min(Math.max(value, min), max);
}

/**
 * Weighted average of score components.
 * Weights are normalized, so authors can use whole numbers or fractions.
 * Each component value is clamped to the score range before weighting.
 */
export function weightedScore(
  components: readonly ScoreComponent[],
  bounds: ScoreBounds = DEFAULT_BOUNDS,
): ScoreBreakdown {
  if (components.length === 0) {
    throw new DomainError("a score needs at least one component");
  }

  let weightSum = 0;
  for (const component of components) {
    if (!Number.isFinite(component.value)) {
      throw new DomainError(`component "${component.key}" has a non-finite value`);
    }
    if (!Number.isFinite(component.weight) || component.weight < 0) {
      throw new DomainError(`component "${component.key}" has an invalid weight`);
    }
    weightSum += component.weight;
  }

  if (weightSum <= 0) {
    throw new DomainError("score weights must sum to a positive number");
  }

  const normalized = components.map((component) => ({
    ...component,
    value: clamp(component.value, bounds.min, bounds.max),
  }));

  const rawTotal =
    normalized.reduce((sum, component) => sum + component.value * component.weight, 0) / weightSum;

  return {
    components: normalized,
    total: Math.round(clamp(rawTotal, bounds.min, bounds.max) * 100) / 100,
  };
}
