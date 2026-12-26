import { describe, expect, it } from "vitest";
import {
  applyCableAction,
  createCableMission,
  createCableMissionState,
  createEngine,
  DomainError,
  movementDrain,
  stepCableMission,
  toCableSnapshot,
  VESSEL,
  type CableMissionState,
  type RovState,
} from "@/domain";

function deployed(overrides: Partial<RovState> = {}): CableMissionState {
  const still: CableMissionState = { ...createCableMissionState(1), currents: [] };
  const state = applyCableAction(still, { type: "deploy" });
  return { ...state, rov: { ...state.rov, ...overrides } };
}

function tick(state: CableMissionState, times = 1): CableMissionState {
  let next = state;
  for (let index = 0; index < times; index += 1) {
    next = stepCableMission(next);
  }
  return next;
}

describe("ROV lifecycle", () => {
  it("starts docked at the vessel with full resources", () => {
    const snapshot = createEngine(createCableMission(1), { seed: 1 }).snapshot();

    expect(snapshot.phase).toBe("briefing");
    expect(snapshot.metrics.battery).toBe(100);
    expect(snapshot.metrics.hull).toBe(100);
    expect(snapshot.metrics.tool).toBe(100);
    expect(snapshot.metrics.tether).toBe(30);
    expect(snapshot.metrics.clock).toBe(0);
    expect(snapshot.mission?.status).toBe("planned");
    expect(snapshot.mission?.rov.status).toBe("docked");
    expect(snapshot.mission?.rov).toMatchObject({ x: VESSEL.x, y: VESSEL.y, depthRating: 220 });
  });

  it("deploys only from the dock", () => {
    const engine = createEngine(createCableMission(1), { seed: 1 });

    expect(engine.dispatch({ type: "deploy" }).mission?.rov.status).toBe("deployed");
    expect(() => engine.dispatch({ type: "deploy" })).toThrow(DomainError);
  });

  it("refuses to recover or abort before deployment", () => {
    const state = createCableMissionState(1);

    expect(() => applyCableAction(state, { type: "recover" })).toThrow(DomainError);
    expect(() => applyCableAction(state, { type: "abort" })).toThrow(DomainError);
  });

  it("recovers immediately next to the vessel and ends the session", () => {
    const engine = createEngine(createCableMission(1), { seed: 1 });
    engine.dispatch({ type: "deploy" });

    const recovered = engine.dispatch({ type: "recover" });

    expect(recovered.mission?.rov.status).toBe("recovered");
    expect(recovered.phase).toBe("ended");
    expect(() => engine.tick()).toThrow(DomainError);
    expect(() => engine.dispatch({ type: "recover" })).toThrow(DomainError);
  });

  it("asks for the way home when recovering from afar, then recovers on arrival", () => {
    const away = deployed({ position: { x: 10, y: 12 } });
    const returning = applyCableAction(away, { type: "recover" });

    expect(returning.rov.status).toBe("returning");

    const home: CableMissionState = { ...returning, rov: { ...returning.rov, position: { x: 2.5, y: 12 } } };
    expect(stepCableMission(home).rov.status).toBe("recovered");
  });

  it("marks an aborted mission without ending it", () => {
    const aborted = applyCableAction(deployed(), { type: "abort" });

    expect(aborted.mission.status).toBe("aborted");
    expect(aborted.rov.status).toBe("returning");
  });

  it("rejects unknown actions and unexpected payloads", () => {
    const state = deployed();

    expect(() => applyCableAction(state, { type: "repair" })).toThrow(DomainError);
    expect(() => applyCableAction(state, { type: "deploy", payload: { x: 0, y: 0 } })).toThrow(DomainError);
    expect(() => applyCableAction(state, { type: "ping", payload: { x: 0 } })).toThrow(DomainError);
  });
});

describe("battery (constraint C1)", () => {
  it("drains 0.05 % per idle tick", () => {
    expect(tick(deployed()).rov.battery).toBeCloseTo(99.95, 10);
  });

  it("drains 0.2 % per tick with the light on", () => {
    const state = applyCableAction(deployed(), { type: "toggleCamera" });

    expect(tick(state).rov.battery).toBeCloseTo(99.75, 10);
  });

  it("charges movement by speed mode: 0.2 / 0.4 / 0.7 % per tick", () => {
    expect(movementDrain("eco")).toBeCloseTo(0.2, 10);
    expect(movementDrain("normal")).toBeCloseTo(0.4, 10);
    expect(movementDrain("boost")).toBeCloseTo(0.7, 10);
  });

  it("adds idle and movement drain on a moving tick", () => {
    const state = applyCableAction(deployed(), { type: "move", payload: { x: 1, y: 0 } });

    expect(tick(state).rov.battery).toBeCloseTo(99.55, 10);
  });

  it("clamps at zero instead of going negative", () => {
    const state = deployed({ battery: 0.01 });

    expect(tick(state).rov.battery).toBe(0);
  });
});

describe("hull (constraint C9)", () => {
  it("clamps the hull at zero", () => {
    const state = deployed({ hull: 5, position: { x: 8.9, y: 5.5 } });
    const next = stepCableMission({
      ...state,
      intents: { move: { x: 1, y: 0 }, ping: false, repairTargetId: null },
    });

    expect(next.rov.hull).toBe(0);
  });
});

describe("constraint C11 — ROV lost away from the vessel", () => {
  it("loses the ROV when the battery runs out far from home", () => {
    const state = deployed({ battery: 0.01, position: { x: 20, y: 12 } });

    expect(stepCableMission(state).rov.status).toBe("lost");
  });

  it("surfaces instead of losing the ROV next to the vessel", () => {
    const state = deployed({ battery: 0.01, position: { x: VESSEL.x, y: VESSEL.y } });

    expect(stepCableMission(state).rov.status).toBe("recovered");
  });

  it("loses the ROV when the hull is destroyed away from home", () => {
    const state = deployed({ hull: 5, position: { x: 8.9, y: 5.5 } });
    const collided = stepCableMission({
      ...state,
      intents: { move: { x: 1, y: 0 }, ping: false, repairTargetId: null },
    });

    expect(collided.rov.status).toBe("lost");
  });
});

describe("snapshot projection", () => {
  it("exposes the documented HUD metrics", () => {
    const snapshot = toCableSnapshot(deployed());

    expect(snapshot.metrics).toEqual({
      battery: 100,
      hull: 100,
      tool: 100,
      tether: 30,
      clock: 0,
      inspectedSegments: 0,
      totalSegments: 12,
      detectedAnomalies: 0,
      diagnosedAnomalies: 0,
      repairedAnomalies: 0,
      totalAnomalies: 4,
      budget: 11200,
      reputation: 50,
    });
    expect(snapshot.mission?.columns).toBe(40);
    expect(snapshot.mission?.rows).toBe(24);
    expect(snapshot.mission?.tileSize).toBe(1);
  });

  it("returns a fresh projection that cannot mutate the domain", () => {
    const state = deployed();
    const first = toCableSnapshot(state);

    (first.mission?.rov as { x: number }).x = 999;
    (first.metrics as { battery: number }).battery = -1;

    expect(toCableSnapshot(state).mission?.rov.x).toBe(VESSEL.x);
    expect(toCableSnapshot(state).metrics.battery).toBe(100);
  });
});