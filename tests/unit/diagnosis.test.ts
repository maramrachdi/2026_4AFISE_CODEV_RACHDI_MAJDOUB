import { describe, expect, it } from "vitest";
import {
  applyCableAction,
  createCableMissionState,
  DIAGNOSIS_TICKS,
  repairTicksRequired,
  stepCableMission,
  toCableSnapshot,
  type AnomalyState,
  type CableMissionState,
  type RovState,
} from "@/domain";

interface Fixture {
  readonly state: CableMissionState;
  readonly target: AnomalyState;
}

function detected(overrides: Partial<RovState> = {}): Fixture {
  const still: CableMissionState = { ...createCableMissionState(1), currents: [] };
  const deployed = applyCableAction(still, { type: "deploy" });
  const target = deployed.anomalies[0];
  if (!target) {
    throw new Error("the mission generated no anomaly");
  }

  const state: CableMissionState = {
    ...deployed,
    anomalies: deployed.anomalies.map((anomaly) =>
      anomaly.id === target.id ? { ...anomaly, status: "detected" as const } : anomaly,
    ),
    rov: {
      ...deployed.rov,
      ...overrides,
      position: overrides.position ?? { ...target.position },
      heading: overrides.heading ?? { x: 1, y: 0 },
    },
  };

  return { state, target: { ...target, status: "detected" } };
}

function withCamera(state: CableMissionState): CableMissionState {
  return applyCableAction(state, { type: "toggleCamera" });
}

function tick(state: CableMissionState, times = 1): CableMissionState {
  let next = state;
  for (let index = 0; index < times; index += 1) {
    next = stepCableMission(next);
  }
  return next;
}

function anomalyOf(state: CableMissionState, id: string): AnomalyState {
  const anomaly = state.anomalies.find((item) => item.id === id);
  if (!anomaly) {
    throw new Error(`missing anomaly ${id}`);
  }
  return anomaly;
}

describe("camera diagnosis (DOMAIN_MODEL §6.3)", () => {
  it("diagnoses a detected contact after three consecutive ticks in the cone", () => {
    const { state, target } = detected();
    const started = withCamera(state);

    expect(anomalyOf(tick(started, DIAGNOSIS_TICKS - 1), target.id).status).toBe("detected");

    const done = tick(started, DIAGNOSIS_TICKS);
    expect(anomalyOf(done, target.id).status).toBe("diagnosed");
    expect(anomalyOf(done, target.id).diagnosisProgress).toBe(DIAGNOSIS_TICKS);

    const contact = toCableSnapshot(done).mission?.contacts.find((item) => item.id === target.id);
    expect(contact).toMatchObject({
      status: "diagnosed",
      type: target.type,
      severity: target.severity,
      repairProgress: 0,
      repairTicksRequired: repairTicksRequired(target.severity),
    });
  });

  it("resets the streak when the light is switched off", () => {
    const { state, target } = detected();
    const started = tick(withCamera(state), DIAGNOSIS_TICKS - 1);
    const dark = applyCableAction(started, { type: "toggleCamera" });

    expect(anomalyOf(tick(dark, 1), target.id).diagnosisProgress).toBe(0);

    const relit = applyCableAction(tick(dark, 1), { type: "toggleCamera" });
    expect(anomalyOf(tick(relit, DIAGNOSIS_TICKS - 1), target.id).status).toBe("detected");
    expect(anomalyOf(tick(relit, DIAGNOSIS_TICKS), target.id).status).toBe("diagnosed");
  });

  it("resets the streak when the contact leaves the 90 degree cone", () => {
    const probe = detected();
    const target = probe.target;
    const { state } = detected({
      position: { x: target.position.x - 2, y: target.position.y },
      heading: { x: 1, y: 0 },
    });
    const facing = withCamera(state);

    const started = tick(facing, DIAGNOSIS_TICKS - 1);
    expect(anomalyOf(started, target.id).diagnosisProgress).toBe(DIAGNOSIS_TICKS - 1);

    const turned: CableMissionState = {
      ...started,
      rov: { ...started.rov, heading: { x: -1, y: 0 } },
    };
    expect(anomalyOf(tick(turned, 1), target.id).diagnosisProgress).toBe(0);
  });

  it("resets the streak when the contact leaves camera range", () => {
    const probe = detected();
    const target = probe.target;
    const { state } = detected({
      position: { x: target.position.x - 2, y: target.position.y },
      heading: { x: 1, y: 0 },
    });
    const started = tick(withCamera(state), DIAGNOSIS_TICKS - 1);
    const farther: CableMissionState = {
      ...started,
      rov: { ...started.rov, position: { x: target.position.x - 3, y: target.position.y } },
    };

    expect(anomalyOf(tick(farther, 1), target.id).diagnosisProgress).toBe(0);
  });

  it("never diagnoses a hidden anomaly or exposes its type early", () => {
    const still: CableMissionState = { ...createCableMissionState(1), currents: [] };
    const deployed = withCamera(applyCableAction(still, { type: "deploy" }));
    const after = tick(deployed, DIAGNOSIS_TICKS + 1);

    expect(after.anomalies.every((anomaly) => anomaly.status === "hidden")).toBe(true);
    expect(toCableSnapshot(after).mission?.contacts).toEqual([]);
    expect(toCableSnapshot(after).metrics.diagnosedAnomalies).toBe(0);
  });
});
