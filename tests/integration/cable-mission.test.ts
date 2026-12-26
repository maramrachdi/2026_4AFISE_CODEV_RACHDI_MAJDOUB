import { describe, expect, it } from "vitest";
import {
  applyCableAction,
  CABLE_MISSION_MAX_TICKS,
  createCableMission,
  createCableMissionState,
  createEngine,
  distance,
  isInsideMap,
  stepCableMission,
  TETHER_RADIUS,
  toCableSnapshot,
  VESSEL,
  type CableMissionState,
  type SimulationSnapshot,
} from "@/domain";

function still(): CableMissionState {
  const state: CableMissionState = { ...createCableMissionState(11), currents: [] };
  return applyCableAction(state, { type: "deploy" });
}

function run(state: CableMissionState, ticks: number): CableMissionState {
  let next = state;
  for (let index = 0; index < ticks; index += 1) {
    next = stepCableMission(next);
  }
  return next;
}

function play(seed: number): readonly SimulationSnapshot[] {
  const engine = createEngine(createCableMission(seed), { seed });
  const history: SimulationSnapshot[] = [engine.snapshot()];

  history.push(engine.dispatch({ type: "deploy" }));
  history.push(engine.dispatch({ type: "toggleCamera" }));
  history.push(engine.dispatch({ type: "move", payload: { x: 1, y: 0 } }));

  for (let index = 0; index < 20; index += 1) {
    history.push(engine.tick());
  }
  history.push(engine.dispatch({ type: "ping" }));
  for (let index = 0; index < 5; index += 1) {
    history.push(engine.tick());
  }

  return history;
}

describe("M-01 exploration run", () => {
  it("patrols the cable at boost and inspects every segment inside the tether", () => {
    const state = run(
      applyCableAction(still(), { type: "setSpeed", payload: { speed: 2 } }),
      0,
    );
    const surveying = applyCableAction(
      applyCableAction(state, { type: "toggleCamera" }),
      { type: "move", payload: { x: 1, y: 0 } },
    );
    const finished = run(surveying, 95);
    const metrics = toCableSnapshot(finished).metrics;

    expect(metrics.inspectedSegments).toBe(12);
    expect(metrics.battery).toBeGreaterThan(0);
    expect(metrics.clock).toBe(95);
    expect(metrics.detectedAnomalies).toBe(0);
    expect(finished.rov.position.x).toBeLessThanOrEqual(VESSEL.x + TETHER_RADIUS);
  });

  it("keeps every invariant across the whole run", () => {
    let state = applyCableAction(
      applyCableAction(still(), { type: "toggleCamera" }),
      { type: "move", payload: { x: 1, y: 0 } },
    );

    for (let tick = 0; tick < 200; tick += 1) {
      state = stepCableMission(state);
      const { battery, hull, clock } = toCableSnapshot(state).metrics;

      expect(battery).toBeGreaterThanOrEqual(0);
      expect(battery).toBeLessThanOrEqual(100);
      expect(hull).toBeGreaterThanOrEqual(0);
      expect(hull).toBeLessThanOrEqual(100);
      expect(clock).toBeLessThanOrEqual(CABLE_MISSION_MAX_TICKS);
      expect(isInsideMap(state.rov.position)).toBe(true);
      expect(distance(state.rov.position, VESSEL)).toBeLessThanOrEqual(TETHER_RADIUS + 0.001);
    }
  });

  it("recovers the ROV after a short hop", () => {
    const away = run(
      applyCableAction(still(), { type: "move", payload: { x: 1, y: 0 } }),
      10,
    );
    const returning = applyCableAction(away, { type: "recover" });

    expect(returning.rov.status).toBe("returning");

    const home = applyCableAction(returning, { type: "move", payload: { x: -1, y: 0 } });
    const back = run(home, 12);

    expect(back.rov.status).toBe("recovered");
    expect(back.mission.status).toBe("partial");
    expect(toCableSnapshot(back).mission?.status).toBe("partial");
  });

  it("replays the same snapshots for the same seed and intents", () => {
    expect(play(7)).toEqual(play(7));
  });

  it("ends with a score inside the documented range", () => {
    const engine = createEngine(createCableMission(7), { seed: 7 });
    engine.dispatch({ type: "deploy" });
    engine.dispatch({ type: "move", payload: { x: 1, y: 0 } });
    for (let index = 0; index < 30; index += 1) {
      engine.tick();
    }

    const score = engine.score();
    expect(score.total).toBeGreaterThanOrEqual(0);
    expect(score.total).toBeLessThanOrEqual(100);
    expect(score.components.map((component) => component.key)).toEqual([
      "coverage",
      "detection",
      "diagnosis",
      "repair",
      "efficiency",
    ]);
    expect(engine.snapshot().metrics.clock).toBe(30);
  });

  it("replays a diagnosed and repaired contact through the typed snapshot", () => {
    const base = applyCableAction(
      { ...createCableMissionState(7), currents: [] },
      { type: "deploy" },
    );
    const target = base.anomalies[0];
    if (!target) {
      throw new Error("the mission generated no anomaly");
    }
    const prepared: CableMissionState = {
      ...base,
      rov: { ...base.rov, position: { ...target.position } },
      anomalies: base.anomalies.map((anomaly) =>
        anomaly.id === target.id
          ? { ...anomaly, status: "diagnosed" as const, diagnosisProgress: 3 }
          : anomaly,
      ),
    };
    const withCamera = applyCableAction(prepared, { type: "toggleCamera" });
    const diagnosed = run(withCamera, 3);
    const cameraOff = applyCableAction(diagnosed, { type: "toggleCamera" });
    const repairing = applyCableAction(cameraOff, { type: "repair" });
    const repaired = run(repairing, 10 * target.severity + 1);
    const snapshot = toCableSnapshot(repaired);
    const contact = snapshot.mission?.contacts.find((item) => item.id === target.id);

    expect(snapshot.metrics.diagnosedAnomalies).toBe(1);
    expect(snapshot.metrics.repairedAnomalies).toBe(1);
    expect(contact?.status).toBe("repaired");
    expect(snapshot.mission?.contacts.every((item) => item.status !== "detected")).toBe(true);
  });
});