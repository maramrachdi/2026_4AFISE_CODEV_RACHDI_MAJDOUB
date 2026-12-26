import type { MissionSnapshot } from "./snapshot";

/** Deterministic random source returning values in `[0, 1)`. */
export type RandomSource = () => number;

/** Lifecycle of a single game session. */
export type SimulationPhase = "briefing" | "running" | "ended";

/**
 * Framework-agnostic view of the simulation, safe to send to the UI.
 *
 * `metrics` is the HUD projection and stays generic so any scenario can use the
 * engine. A mission scenario may additionally publish a typed world view through
 * `mission` (M3); the generic engine never reads it — see ADR 009.
 */
export interface SimulationSnapshot<
  M extends Readonly<Record<string, number>> = Readonly<Record<string, number>>,
> {
  readonly tick: number;
  readonly maxTicks: number;
  readonly phase: SimulationPhase;
  readonly metrics: M;
  readonly mission?: MissionSnapshot;
}

/** Player intent. `payload` is optional so parameterless levers stay simple. */
export interface DomainAction {
  readonly type: string;
  readonly payload?: Readonly<Record<string, number>>;
}

/** Everything a domain step may read besides the state itself. */
export interface TickContext {
  readonly tick: number;
  readonly random: RandomSource;
}

export interface ScoreComponent {
  readonly key: string;
  readonly value: number;
  readonly weight: number;
}

export interface ScoreBreakdown {
  readonly components: readonly ScoreComponent[];
  /** Final score, clamped to `[0, 100]` and rounded to 2 decimals. */
  readonly total: number;
  /** Weighted base before penalty (M5). */
  readonly base?: number;
  /** Penalty deducted from the base (M5). */
  readonly penalty?: number;
}

/**
 * Contract the UI and the engine share with a concrete scenario.
 * Implementations must be pure: no clock, no I/O, no shared mutable state.
 */
export interface DomainRules<
  S,
  M extends Readonly<Record<string, number>> = Readonly<Record<string, number>>,
> {
  readonly id: string;
  readonly maxTicks: number;
  createInitialState(): S;
  applyAction(state: S, action: DomainAction): S;
  step(state: S, context: TickContext): S;
  isFinished(state: S): boolean;
  toSnapshot(state: S): SimulationSnapshot<M>;
  score(state: S): ScoreBreakdown;
}

export interface Engine<
  S,
  M extends Readonly<Record<string, number>> = Readonly<Record<string, number>>,
> {
  readonly rulesId: string;
  snapshot(): SimulationSnapshot<M>;
  score(): ScoreBreakdown;
  dispatch(action: DomainAction): SimulationSnapshot<M>;
  tick(): SimulationSnapshot<M>;
}