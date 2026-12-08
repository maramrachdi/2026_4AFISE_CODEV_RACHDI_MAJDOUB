import { describe, expect, it } from "vitest";
import {
  createEngine,
  createRandomSource,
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

const endlessRules: DomainRules<CounterState> = {
  ...counterRules,
  id: "endless",
  maxTicks: 3,
  isFinished: () => false,
};

function replay(seed: number): SimulationSnapshot[] {
  const engine = createEngine(counterRules, { seed });
  return [
    engine.snapshot(),
    engine.dispatch({ type: "increment" }),
    engine.tick(),
    engine.dispatch({ type: "increment" }),
    engine.tick(),
  ];
}

describe("deterministic engine contract", () => {
  it("replays identically for the same seed and ordered intents", () => {
    expect(replay(99)).toEqual(replay(99));
  });

  it("stays in briefing until the first tick", () => {
    const engine = createEngine(counterRules, { seed: 7 });
    const afterAction = engine.dispatch({ type: "increment" });

    expect(afterAction.tick).toBe(0);
    expect(afterAction.phase).toBe("briefing");
    expect(engine.tick().phase).toBe("running");
  });

  it("isolates engine state from mutations of a returned snapshot", () => {
    const engine = createEngine(counterRules, { seed: 7 });
    const snapshot = engine.snapshot();
    const metrics = snapshot.metrics as Record<string, number>;

    metrics.value = 999;

    expect(engine.snapshot().metrics.value).toBe(0);
  });

  it("ends exactly at maxTicks even when the rules never finish", () => {
    const engine = createEngine(endlessRules, { seed: 1 });

    expect(engine.tick().tick).toBe(1);
    expect(engine.tick().tick).toBe(2);

    const last = engine.tick();
    expect(last.tick).toBe(3);
    expect(last.phase).toBe("ended");
    expect(() => engine.tick()).toThrow(DomainError);
  });

  it("normalizes seeds to uint32 before generating", () => {
    expect(createRandomSource(-1)()).toBe(createRandomSource(2 ** 32 - 1)());

    expect(createRandomSource(2 ** 32)()).toBe(createRandomSource(0)());
  });
});
