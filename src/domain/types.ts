/** Deterministic random source returning values in `[0, 1)`. */
export type RandomSource = () => number;

/** Lifecycle of a single game session. */
export type SimulationPhase = "briefing" | "running" | "ended";

/** Framework-agnostic view of the simulation, safe to send to the UI. */
export interface SimulationSnapshot {
  readonly tick: number;
  readonly maxTicks: number;
  readonly phase: SimulationPhase;
  readonly metrics: Readonly<Record<string, number>>;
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
  /** Weighted average, clamped to `[0, 100]` and rounded to 2 decimals. */
  readonly total: number;
}

/**
 * Contract the UI and the engine share with a concrete scenario.
 * Implementations must be pure: no clock, no I/O, no shared mutable state.
 */
export interface DomainRules<S> {
  readonly id: string;
  readonly maxTicks: number;
  createInitialState(): S;
  applyAction(state: S, action: DomainAction): S;
  step(state: S, context: TickContext): S;
  isFinished(state: S): boolean;
  toSnapshot(state: S): SimulationSnapshot;
  score(state: S): ScoreBreakdown;
}

export interface Engine<S> {
  readonly rulesId: string;
  snapshot(): SimulationSnapshot;
  score(): ScoreBreakdown;
  dispatch(action: DomainAction): SimulationSnapshot;
  tick(): SimulationSnapshot;
}
