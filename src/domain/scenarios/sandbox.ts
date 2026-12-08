import { DomainError } from "../errors";
import { clamp, weightedScore } from "../scoring";
import type { DomainAction, DomainRules, ScoreBreakdown, SimulationSnapshot } from "../types";

/**
 * SCAFFOLD SCENARIO — NOT THE ASSIGNED DOMAIN.
 * It exists only to exercise the engine end-to-end (UI, integration tests,
 * Docker smoke test) until the course domain is confirmed. Replace it with
 * `src/domain/scenarios/<real-domain>.ts` and delete this file + its tests.
 * See docs/adr/007-domain-neutral-scaffold.md.
 */
export interface SandboxState {
  readonly backlog: number;
  readonly capacity: number;
  readonly budget: number;
  readonly quality: number;
}

export const SANDBOX_MAX_TICKS = 12;

const HIRE_COST = 20;
const LAYOFF_SEVERANCE = 10;
const QUALITY_INVESTMENT_COST = 15;
const MIN_CAPACITY = 1;
const TICK_COST_PER_CAPACITY = 2;

const initialState: SandboxState = {
  backlog: 24,
  capacity: 6,
  budget: 120,
  quality: 80,
};

function assertNoPayload(action: DomainAction): void {
  if (action.payload !== undefined) {
    throw new DomainError(`action "${action.type}" does not accept a payload`);
  }
}

function applyAction(state: SandboxState, action: DomainAction): SandboxState {
  assertNoPayload(action);

  switch (action.type) {
    case "hire":
      if (state.budget < HIRE_COST) {
        throw new DomainError("not enough budget to hire");
      }
      return { ...state, capacity: state.capacity + 1, budget: state.budget - HIRE_COST };

    case "layoff":
      if (state.capacity <= MIN_CAPACITY) {
        throw new DomainError("capacity cannot go below 1");
      }
      return {
        ...state,
        capacity: state.capacity - 1,
        budget: state.budget + LAYOFF_SEVERANCE,
      };

    case "invest-quality":
      if (state.budget < QUALITY_INVESTMENT_COST) {
        throw new DomainError("not enough budget to invest in quality");
      }
      return {
        ...state,
        budget: state.budget - QUALITY_INVESTMENT_COST,
        quality: clamp(state.quality + 10),
      };

    default:
      throw new DomainError(`unknown action: ${action.type}`);
  }
}

function step(state: SandboxState, random: () => number): SandboxState {
  // Arrivals are the only stochastic input, and they come from the seeded RNG.
  const arrivals = 4 + Math.floor(random() * 3);
  const available = state.backlog + arrivals;
  const served = Math.min(available, state.capacity);
  const backlog = available - served;
  const budget = Math.max(0, state.budget - state.capacity * TICK_COST_PER_CAPACITY);
  const qualityDelta = backlog > 30 ? -3 : backlog > 15 ? -1 : 1;

  return { ...state, backlog, budget, quality: clamp(state.quality + qualityDelta) };
}

function isFinished(state: SandboxState): boolean {
  return state.budget <= 0 || state.quality <= 0;
}

function toSnapshot(state: SandboxState): SimulationSnapshot {
  return {
    tick: 0,
    maxTicks: SANDBOX_MAX_TICKS,
    phase: "running",
    metrics: {
      backlog: state.backlog,
      capacity: state.capacity,
      budget: state.budget,
      quality: state.quality,
    },
  };
}

export function scoreSandbox(state: SandboxState): ScoreBreakdown {
  return weightedScore([
    { key: "service", value: clamp(100 - state.backlog * 2), weight: 0.5 },
    { key: "finances", value: clamp(state.budget), weight: 0.3 },
    { key: "quality", value: clamp(state.quality), weight: 0.2 },
  ]);
}

export const sandboxRules: DomainRules<SandboxState> = {
  id: "sandbox",
  maxTicks: SANDBOX_MAX_TICKS,
  createInitialState: () => initialState,
  applyAction,
  step: (state, context) => step(state, context.random),
  isFinished,
  toSnapshot,
  score: scoreSandbox,
};
