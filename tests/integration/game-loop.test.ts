import { describe, expect, it } from "vitest";
import {
  createEngine,
  DomainError,
  sandboxRules,
  SANDBOX_MAX_TICKS,
  type Engine,
  type SandboxState,
  type SimulationSnapshot,
} from "@/domain";

interface Run {
  readonly engine: Engine<SandboxState>;
  readonly history: readonly SimulationSnapshot[];
}

function play(seed: number, maxTicks: number): Run {
  const engine = createEngine(sandboxRules, { seed });
  const history: SimulationSnapshot[] = [engine.snapshot()];

  while (history.length <= maxTicks && engine.snapshot().phase !== "ended") {
    history.push(engine.tick());
  }

  return { engine, history };
}

describe("full game loop", () => {
  it("replays the same run for the same seed", () => {
    const first = play(7, SANDBOX_MAX_TICKS);
    const second = play(7, SANDBOX_MAX_TICKS);

    expect(second.history).toEqual(first.history);
  });

  it("ends the session within the tick budget", () => {
    const { history } = play(7, 50);
    const last = history[history.length - 1];

    expect(last).toBeDefined();
    expect(last?.phase).toBe("ended");
    expect(last?.tick).toBeLessThanOrEqual(SANDBOX_MAX_TICKS);
  });

  it("refuses to keep playing after the session ended", () => {
    const { engine } = play(7, 50);

    expect(engine.snapshot().phase).toBe("ended");
    expect(() => engine.tick()).toThrow(DomainError);
  });

  it("keeps every metric inside its domain constraints", () => {
    const { history } = play(11, SANDBOX_MAX_TICKS);

    for (const snapshot of history) {
      const backlog = snapshot.metrics.backlog ?? Number.NaN;
      const capacity = snapshot.metrics.capacity ?? Number.NaN;
      const budget = snapshot.metrics.budget ?? Number.NaN;
      const quality = snapshot.metrics.quality ?? Number.NaN;

      expect(Number.isFinite(backlog)).toBe(true);
      expect(backlog).toBeGreaterThanOrEqual(0);
      expect(capacity).toBeGreaterThanOrEqual(1);
      expect(budget).toBeGreaterThanOrEqual(0);
      expect(quality).toBeGreaterThanOrEqual(0);
      expect(quality).toBeLessThanOrEqual(100);
    }
  });

  it("reflects a hiring decision in the next tick", () => {
    const engine = createEngine(sandboxRules, { seed: 3 });

    const hired = engine.dispatch({ type: "hire" });
    expect(hired.metrics.capacity).toBe(7);
    expect(hired.metrics.budget).toBe(100);

    const afterTick = engine.tick();
    expect(afterTick.metrics.budget).toBe(86);
    expect(afterTick.tick).toBe(1);
  });

  it("exposes a stable score for a finished session", () => {
    const { engine } = play(7, 50);

    const first = engine.score();
    const second = engine.score();

    expect(second).toEqual(first);
    expect(first.total).toBeGreaterThanOrEqual(0);
    expect(first.total).toBeLessThanOrEqual(100);
  });
});
