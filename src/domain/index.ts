export { DomainError } from "./errors";
export { createEngine, type EngineOptions } from "./engine";
export { createRandomSource } from "./random";
export { clamp, weightedScore, MIN_SCORE, MAX_SCORE, type ScoreBounds } from "./scoring";
export {
  sandboxRules,
  scoreSandbox,
  SANDBOX_MAX_TICKS,
  type SandboxState,
} from "./scenarios/sandbox";
export type {
  DomainAction,
  DomainRules,
  Engine,
  RandomSource,
  ScoreBreakdown,
  ScoreComponent,
  SimulationPhase,
  SimulationSnapshot,
  TickContext,
} from "./types";
