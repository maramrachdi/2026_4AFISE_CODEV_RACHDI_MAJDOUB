import { DomainError } from "./errors";
import type {
  DomainAction,
  DomainRules,
  Engine,
  ScoreBreakdown,
  SimulationSnapshot,
} from "./types";
import { createRandomSource } from "./random";

export interface EngineOptions {
  readonly seed: number;
}

/**
 * Generic, framework-agnostic simulation driver.
 * It owns the tick counter and the RNG; all rules are delegated to `DomainRules`.
 */
export function createEngine<
  S,
  M extends Readonly<Record<string, number>> = Readonly<Record<string, number>>,
>(rules: DomainRules<S, M>, options: EngineOptions): Engine<S, M> {
  if (!Number.isInteger(options.seed)) {
    throw new DomainError(`seed must be an integer, received ${options.seed}`);
  }

  let state = rules.createInitialState();
  let tick = 0;
  let finished = rules.isFinished(state);
  const random = createRandomSource(options.seed);

  const snapshot = (): SimulationSnapshot<M> => ({
    ...rules.toSnapshot(state),
    tick,
    maxTicks: rules.maxTicks,
    phase: finished ? "ended" : tick === 0 ? "briefing" : "running",
  });

  return {
    rulesId: rules.id,

    snapshot,

    score(): ScoreBreakdown {
      return rules.score(state);
    },

    dispatch(action: DomainAction): SimulationSnapshot<M> {
      if (finished) {
        throw new DomainError("cannot dispatch an action after the simulation ended");
      }
      state = rules.applyAction(state, action);
      // A decision can end the session on its own (recovering the ROV, for
      // example), so the phase is re-evaluated here and not only in `tick`.
      if (rules.isFinished(state)) {
        finished = true;
      }
      return snapshot();
    },

    tick(): SimulationSnapshot<M> {
      if (finished) {
        throw new DomainError("cannot advance a finished simulation");
      }
      tick += 1;
      state = rules.step(state, { tick, random });
      if (rules.isFinished(state) || tick >= rules.maxTicks) {
        finished = true;
      }
      return snapshot();
    },
  };
}