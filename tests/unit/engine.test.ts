import { describe, expect, it } from "vitest";
import {
  createEngine,
  DomainError,
  weightedScore,
  type DomainRules,
  type SimulationSnapshot,
} from "@/domain";

interface CounterState {
  readonly value: number;
  readonly rolls: number;
}

const counterRules: DomainRules<CounterState> = {
  id: "counter",
  maxTicks: 2,
  createInitialState: () => ({ value: 0, rolls: 0 }),
  applyAction: (state, action) => {
    if (action.type !== "increment") {
      throw new DomainError(`unknown action: ${action.type}`);
    }
    return { ...state, value: state.value + 1 };
  },
  step: (state, context) => ({
    value: state.value + Math.floor(context.random() * 10),
    rolls: state.rolls + 1,
  }),
  isFinished: (state) => state.value >= 100,
  toSnapshot: (state): SimulationSnapshot => ({
    tick: 0,
    maxTicks: 2,
    phase: "running",
    metrics: { value: state.value, rolls: state.rolls },
  }),
  score: (state) => weightedScore([{ key: "value", value: state.value, weight: 1 }]),
};

describe("createEngine", () => {
  it("starts in briefing at tick zero", () => {
    const engine = createEngine(counterRules, { seed: 7 });
    const snapshot = engine.snapshot();

    expect(engine.rulesId).toBe("counter");
    expect(snapshot.tick).toBe(0);
    expect(snapshot.phase).toBe("briefing");
    expect(snapshot.metrics.value).toBe(0);
  });

  it("applies actions without advancing the tick", () => {
    const engine = createEngine(counterRules, { seed: 7 });

    engine.dispatch({ type: "increment" });
    engine.dispatch({ type: "increment" });

    expect(engine.snapshot().tick).toBe(0);
    expect(engine.snapshot().metrics.value).toBe(2);
  });

  it("rejects unknown actions", () => {
    const engine = createEngine(counterRules, { seed: 7 });

    expect(() => engine.dispatch({ type: "explode" })).toThrow(DomainError);
  });

  it("advances ticks until maxTicks and ends the session", () => {
    const engine = createEngine(counterRules, { seed: 7 });

    expect(engine.tick().phase).toBe("running");
    expect(engine.snapshot().tick).toBe(1);

    const finalSnapshot = engine.tick();
    expect(finalSnapshot.tick).toBe(2);
    expect(finalSnapshot.phase).toBe("ended");
    expect(finalSnapshot.metrics.rolls).toBe(2);
  });

  it("replays identically for the same seed", () => {
    const first = createEngine(counterRules, { seed: 42 });
    const second = createEngine(counterRules, { seed: 42 });

    const runA = [first.tick(), first.tick()];
    const runB = [second.tick(), second.tick()];

    expect(runB).toEqual(runA);
  });

  it("refuses to tick or dispatch after the session ended", () => {
    const engine = createEngine(counterRules, { seed: 42 });
    engine.tick();
    engine.tick();

    expect(engine.snapshot().phase).toBe("ended");
    expect(() => engine.tick()).toThrow(DomainError);
    expect(() => engine.dispatch({ type: "increment" })).toThrow(DomainError);
  });

  it("rejects invalid seeds", () => {
    expect(() => createEngine(counterRules, { seed: 1.5 })).toThrow(DomainError);
    expect(() => createEngine(counterRules, { seed: Number.NaN })).toThrow(DomainError);
  });
});

describe("phase after a decision", () => {
  it("ends the session when the decision itself finishes it", () => {
    const finishingRules: DomainRules<CounterState> = {
      ...counterRules,
      id: "finishing",
      applyAction: (state) => ({ ...state, value: 100 }),
    };
    const engine = createEngine(finishingRules, { seed: 1 });

    const snapshot = engine.dispatch({ type: "increment" });

    expect(snapshot.phase).toBe("ended");
    expect(() => engine.tick()).toThrow(DomainError);
  });
});