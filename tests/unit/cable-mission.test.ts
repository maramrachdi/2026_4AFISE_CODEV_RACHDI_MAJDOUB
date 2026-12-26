import { describe, expect, it } from "vitest";
import {
  ANOMALY_COUNT,
  applyCableAction,
  CABLE_MISSION_MAX_TICKS,
  CABLE_Y,
  cableMetrics,
  createCableMission,
  createCableMissionState,
  createEngine,
  DomainError,
  segmentCenter,
  stepCableMission,
  toCableSnapshot,
  type CableMissionState,
} from "@/domain";

function deployed(): CableMissionState {
  return applyCableAction(createCableMissionState(1), { type: "deploy" });
}

function tick(state: CableMissionState, times: number): CableMissionState {
  let next = state;
  for (let index = 0; index < times; index += 1) {
    next = stepCableMission(next);
  }
  return next;
}

describe("M-01 generation", () => {
  it("seeds four distinct anomalies on the cable", () => {
    const state = createCableMissionState(7);
    const segments = state.anomalies.map((anomaly) => anomaly.segmentIndex);

    expect(state.anomalies).toHaveLength(ANOMALY_COUNT);
    expect(new Set(segments).size).toBe(ANOMALY_COUNT);

    for (const anomaly of state.anomalies) {
      expect(["corrosion", "crack", "abrasion"]).toContain(anomaly.type);
      expect(anomaly.severity).toBeGreaterThanOrEqual(1);
      expect(anomaly.severity).toBeLessThanOrEqual(3);
      expect(anomaly.status).toBe("hidden");
      expect(anomaly.position).toEqual(segmentCenter(anomaly.segmentIndex));
      expect(anomaly.position.y).toBe(CABLE_Y);
    }
  });

  it("starts with a clean cable, three currents zones and the documented world", () => {
    const state = createCableMissionState(7);

    expect(state.cable).toHaveLength(12);
    expect(state.cable.every((segment) => !segment.inspected && segment.inspectionTicks === 0)).toBe(true);
    expect(state.currents).toHaveLength(3);
    expect(state.structures.length).toBeGreaterThan(0);
    expect(state.mission).toMatchObject({ status: "planned", clock: 0, deadline: 600, reward: 5000, cost: 800 });
  });

  it("replays the same world for the same seed and a different one otherwise", () => {
    expect(createCableMissionState(42)).toEqual(createCableMissionState(42));
    expect(createCableMissionState(42)).not.toEqual(createCableMissionState(43));
  });
});

describe("M-01 contract", () => {
  const rules = createCableMission(1);

  it("exposes the documented rules id and deadline", () => {
    expect(rules.id).toBe("ocean-tech/m01-cable-inspection");
    expect(rules.maxTicks).toBe(CABLE_MISSION_MAX_TICKS);
  });

  it("counts mission time from deployment (constraint C8)", () => {
    const deployedState = deployed();

    expect(deployedState.mission.clock).toBe(0);
    expect(tick(deployedState, 25).mission.clock).toBe(25);
  });

  it("ends the mission at the 600-tick deadline", () => {
    const state = tick(deployed(), CABLE_MISSION_MAX_TICKS);

    expect(state.mission.clock).toBe(600);
    expect(rules.isFinished(state)).toBe(true);
  });

  it("stops the engine at maxTicks even without a terminal condition", () => {
    const engine = createEngine(createCableMission(1), { seed: 1 });
    engine.dispatch({ type: "deploy" });

    let snapshot = engine.snapshot();
    while (snapshot.phase !== "ended") {
      snapshot = engine.tick();
    }

    expect(snapshot.tick).toBe(CABLE_MISSION_MAX_TICKS);
    expect(snapshot.mission?.clock).toBe(CABLE_MISSION_MAX_TICKS);
    expect(() => engine.tick()).toThrow(DomainError);
  });
});

describe("M-01 score", () => {
  it("reports the documented weighted components", () => {
    const breakdown = createCableMission(1).score(createCableMissionState(1));
    const keys = breakdown.components.map((component) => component.key);

    expect(keys).toEqual(["coverage", "detection", "diagnosis", "repair", "efficiency"]);
    expect(breakdown.total).toBeGreaterThanOrEqual(0);
    expect(breakdown.total).toBeLessThanOrEqual(100);
  });

  it("scores full coverage once every segment is inspected", () => {
    const state = deployed();
    const inspected: CableMissionState = {
      ...state,
      cable: state.cable.map((segment) => ({ ...segment, inspected: true })),
    };
    const breakdown = createCableMission(1).score(inspected);
    const coverage = breakdown.components.find((component) => component.key === "coverage");

    expect(coverage?.value).toBe(100);
    expect(cableMetrics(inspected).inspectedSegments).toBe(12);
  });

  it("scores diagnosis and repair from the domain state (M4)", () => {
    const state = deployed();
    const [first, second, third, fourth] = state.anomalies;
    if (!first || !second || !third || !fourth) {
      throw new Error("the mission generated no anomaly");
    }
    const advanced: CableMissionState = {
      ...state,
      anomalies: [
        { ...first, status: "diagnosed" },
        { ...second, status: "diagnosed" },
        { ...third, status: "repaired" },
        { ...fourth, status: "hidden" },
      ],
    };
    const breakdown = createCableMission(1).score(advanced);

    expect(breakdown.components.find((component) => component.key === "diagnosis")?.value).toBe(75);
    expect(breakdown.components.find((component) => component.key === "repair")?.value).toBe(25);
    expect(cableMetrics(advanced)).toMatchObject({ diagnosedAnomalies: 3, repairedAnomalies: 1 });
  });
});

describe("snapshot", () => {
  it("never leaks a hidden anomaly", () => {
    const snapshot = toCableSnapshot(createCableMissionState(3));

    expect(snapshot.mission?.contacts).toEqual([]);
    expect(snapshot.metrics.detectedAnomalies).toBe(0);
  });
});
