import { describe, expect, it } from "vitest";
import {
  applyCableAction,
  createCableMissionState,
  DomainError,
  repairTicksRequired,
  repairToolWear,
  stepCableMission,
  toCableSnapshot,
  type AnomalyState,
  type CableMissionState,
} from "@/domain";

const POSITION = { x: 5, y: 12 };

interface Fixture {
  readonly state: CableMissionState;
  readonly target: AnomalyState;
}

function diagnosed(severity = 1, tool = 100): Fixture {
  const still: CableMissionState = { ...createCableMissionState(1), currents: [] };
  const deployed = applyCableAction(still, { type: "deploy" });
  const target = deployed.anomalies[0];
  if (!target) {
    throw new Error("the mission generated no anomaly");
  }

  const updated: AnomalyState = {
    ...target,
    status: "diagnosed",
    severity,
    position: { ...POSITION },
    diagnosisProgress: 3,
    repairProgress: 0,
  };
  const state: CableMissionState = {
    ...deployed,
    rov: { ...deployed.rov, position: { ...POSITION }, tool },
    anomalies: deployed.anomalies.map((anomaly) =>
      anomaly.id === target.id ? updated : anomaly,
    ),
  };

  return { state, target: updated };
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

describe("repair with the arm (DOMAIN_MODEL §6.4, C4–C7)", () => {
  it("completes after 10 x severity ticks and charges battery and tool once", () => {
    const { state, target } = diagnosed(1);
    const started = applyCableAction(state, { type: "repair" });
    expect(started.intents.repairTargetId).toBe(target.id);

    const almost = tick(started, repairTicksRequired(1) - 1);
    expect(anomalyOf(almost, target.id).status).toBe("diagnosed");
    expect(anomalyOf(almost, target.id).repairProgress).toBe(9);
    expect(almost.rov.tool).toBe(100);
    expect(almost.rov.battery).toBeCloseTo(100 - 9 * 0.85, 6);

    const done = tick(almost, 1);
    expect(anomalyOf(done, target.id).status).toBe("repaired");
    expect(anomalyOf(done, target.id).repairProgress).toBe(10);
    expect(done.rov.tool).toBe(100 - repairToolWear(1));
    expect(done.rov.battery).toBeCloseTo(100 - 10 * 0.85, 6);
    expect(done.intents.repairTargetId).toBeNull();
  });

  it("refuses an undiagnosed, out-of-range or under-tooled target", () => {
    const { state, target } = diagnosed(3);

    const undiagnosed: CableMissionState = {
      ...state,
      anomalies: state.anomalies.map((anomaly) =>
        anomaly.id === target.id ? { ...anomaly, status: "detected" as const } : anomaly,
      ),
    };
    expect(() => applyCableAction(undiagnosed, { type: "repair" })).toThrow(DomainError);

    const far: CableMissionState = {
      ...state,
      rov: { ...state.rov, position: { x: POSITION.x + 1.5, y: POSITION.y } },
    };
    expect(() => applyCableAction(far, { type: "repair" })).toThrow(DomainError);

    const weak = diagnosed(3, repairToolWear(3) - 1);
    expect(() => applyCableAction(weak.state, { type: "repair" })).toThrow(DomainError);

    expect(() =>
      applyCableAction(createCableMissionState(1), { type: "repair" }),
    ).toThrow(DomainError);
  });

  it("allows only one repair slot at a time (C7)", () => {
    const { state, target } = diagnosed(1);
    const second = state.anomalies[1];
    if (!second) {
      throw new Error("the mission generated no second anomaly");
    }
    const both: CableMissionState = {
      ...state,
      anomalies: state.anomalies.map((anomaly) =>
        anomaly.id === second.id
          ? {
              ...anomaly,
              status: "diagnosed" as const,
              position: { x: POSITION.x + 0.5, y: POSITION.y },
              diagnosisProgress: 3,
              repairProgress: 0,
            }
          : anomaly,
      ),
    };
    const started = applyCableAction(both, { type: "repair" });

    expect(() => applyCableAction(started, { type: "repair" })).toThrow(DomainError);

    const advanced = tick(started, 1);
    expect(anomalyOf(advanced, target.id).repairProgress).toBe(1);
    expect(anomalyOf(advanced, second.id).repairProgress).toBe(0);
  });

  it("resets progress and releases the target when the ROV leaves range", () => {
    const { state, target } = diagnosed(1);
    const started = tick(applyCableAction(state, { type: "repair" }), 3);
    expect(anomalyOf(started, target.id).repairProgress).toBe(3);

    const away: CableMissionState = {
      ...started,
      rov: { ...started.rov, position: { x: POSITION.x + 1.5, y: POSITION.y } },
    };
    const reset = stepCableMission(away);

    expect(anomalyOf(reset, target.id).repairProgress).toBe(0);
    expect(anomalyOf(reset, target.id).status).toBe("diagnosed");
    expect(reset.intents.repairTargetId).toBeNull();
    expect(reset.rov.battery).toBeCloseTo(started.rov.battery - 0.05, 6);
  });

  it("publishes repair progress only while the contact is diagnosed", () => {
    const { state, target } = diagnosed(2);
    const progressing = tick(applyCableAction(state, { type: "repair" }), 4);
    const contact = toCableSnapshot(progressing).mission?.contacts.find(
      (item) => item.id === target.id,
    );

    expect(contact).toMatchObject({
      status: "diagnosed",
      type: target.type,
      severity: 2,
      repairProgress: 4,
      repairTicksRequired: 20,
    });

    const done = tick(progressing, 16);
    const repaired = toCableSnapshot(done).mission?.contacts.find((item) => item.id === target.id);
    expect(repaired).toMatchObject({ status: "repaired", type: target.type, severity: 2 });
    expect(repaired).not.toHaveProperty("repairProgress");
  });
});
