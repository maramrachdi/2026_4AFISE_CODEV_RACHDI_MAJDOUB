import { describe, expect, it } from "vitest";
import {
  createEngine,
  DomainError,
  sandboxRules,
  SANDBOX_MAX_TICKS,
  scoreSandbox,
  type SandboxState,
  type ScoreBreakdown,
} from "@/domain";

function valueOf(breakdown: ScoreBreakdown, key: string): number {
  const component = breakdown.components.find((item) => item.key === key);
  if (!component) {
    throw new Error(`missing score component: ${key}`);
  }
  return component.value;
}

const zeroRandom = () => 0;

describe("sandbox scenario", () => {
  it("starts from the documented initial state", () => {
    const engine = createEngine(sandboxRules, { seed: 1 });
    const snapshot = engine.snapshot();

    expect(snapshot.maxTicks).toBe(SANDBOX_MAX_TICKS);
    expect(snapshot.metrics).toEqual({
      backlog: 24,
      capacity: 6,
      budget: 120,
      quality: 80,
    });
  });

  it("applies the management levers", () => {
    const engine = createEngine(sandboxRules, { seed: 1 });

    expect(engine.dispatch({ type: "hire" }).metrics).toMatchObject({ capacity: 7, budget: 100 });
    expect(engine.dispatch({ type: "invest-quality" }).metrics).toMatchObject({
      budget: 85,
      quality: 90,
    });
    expect(engine.dispatch({ type: "layoff" }).metrics).toMatchObject({ capacity: 6, budget: 95 });
  });

  it("enforces budget and capacity constraints", () => {
    const poorState: SandboxState = { backlog: 0, capacity: 6, budget: 5, quality: 80 };
    expect(() => sandboxRules.applyAction(poorState, { type: "hire" })).toThrow(DomainError);
    expect(() => sandboxRules.applyAction(poorState, { type: "invest-quality" })).toThrow(
      DomainError,
    );

    const minimalState: SandboxState = { backlog: 0, capacity: 1, budget: 50, quality: 80 };
    expect(() => sandboxRules.applyAction(minimalState, { type: "layoff" })).toThrow(DomainError);
  });

  it("rejects unknown actions and unexpected payloads", () => {
    const engine = createEngine(sandboxRules, { seed: 1 });

    expect(() => engine.dispatch({ type: "strike" })).toThrow(DomainError);
    expect(() => engine.dispatch({ type: "hire", payload: { amount: 2 } })).toThrow(DomainError);
  });

  it("serves the backlog and charges capacity every tick", () => {
    const state: SandboxState = { backlog: 24, capacity: 6, budget: 120, quality: 80 };

    const next = sandboxRules.step(state, { tick: 1, random: zeroRandom });

    // arrivals = 4, served = 6, budget cost = 6 * 2, backlog 22 -> quality -1
    expect(next).toEqual({ backlog: 22, capacity: 6, budget: 108, quality: 79 });
  });

  it("punishes an overloaded backlog with a larger quality drop", () => {
    const state: SandboxState = { backlog: 31, capacity: 1, budget: 120, quality: 50 };

    const next = sandboxRules.step(state, { tick: 1, random: zeroRandom });

    expect(next.backlog).toBe(34);
    expect(next.quality).toBe(47);
    expect(next.budget).toBe(118);
  });

  it("ends when the budget is exhausted", () => {
    const state: SandboxState = { backlog: 0, capacity: 6, budget: 3, quality: 80 };

    const next = sandboxRules.step(state, { tick: 1, random: zeroRandom });

    expect(next.budget).toBe(0);
    expect(sandboxRules.isFinished(next)).toBe(true);
  });

  it("scores the documented weighted formula", () => {
    const breakdown = scoreSandbox({ backlog: 10, capacity: 6, budget: 60, quality: 90 });

    // service = 100 - 10*2 = 80 -> 0.5; finances = 60 -> 0.3; quality = 90 -> 0.2
    expect(valueOf(breakdown, "service")).toBe(80);
    expect(valueOf(breakdown, "finances")).toBe(60);
    expect(breakdown.total).toBe(76);
  });

  it("clamps finances above 100 for the score", () => {
    const breakdown = scoreSandbox({ backlog: 0, capacity: 6, budget: 250, quality: 80 });

    expect(valueOf(breakdown, "finances")).toBe(100);
    expect(breakdown.total).toBe(96);
  });
});
