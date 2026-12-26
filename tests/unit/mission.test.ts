import { describe, expect, it } from "vitest";
import {
  applyCableAction,
  CABLE_MISSION_MAX_TICKS,
  classifyMission,
  createCableMissionState,
  createCableMission,
  stepCableMission,
  toCableSnapshot,
  type AnomalyState,
  type CableMissionState,
} from "@/domain";

function deployed(): CableMissionState {
  const still: CableMissionState = { ...createCableMissionState(1), currents: [] };
  return applyCableAction(still, { type: "deploy" });
}

function repaired(count: number): readonly AnomalyState[] {
  return deployed().anomalies.map((anomaly, index) =>
    index < count ? { ...anomaly, status: "repaired" as const } : anomaly,
  );
}

function tick(state: CableMissionState, times = 1): CableMissionState {
  let next = state;
  for (let index = 0; index < times; index += 1) {
    next = stepCableMission(next);
  }
  return next;
}

describe("mission outcome (DOMAIN_MODEL §4.3)", () => {
  it("succeeds with three of four anomalies repaired and the ROV recovered", () => {
    const state: CableMissionState = { ...deployed(), anomalies: repaired(3) };
    const recovered = applyCableAction(state, { type: "recover" });

    expect(recovered.rov.status).toBe("recovered");
    expect(recovered.mission.status).toBe("success");
    expect(toCableSnapshot(recovered).mission?.status).toBe("success");
    expect(classifyMission(recovered)).toBe("success");
  });

  it("is partial when recovered with unresolved anomalies", () => {
    const recovered = applyCableAction(deployed(), { type: "recover" });

    expect(recovered.mission.status).toBe("partial");
    expect(toCableSnapshot(recovered).mission?.status).toBe("partial");
  });

  it("is partial at the deadline and finalises the score in that tick", () => {
    const base = deployed();
    const almost: CableMissionState = {
      ...base,
      anomalies: repaired(2),
      mission: { ...base.mission, clock: CABLE_MISSION_MAX_TICKS - 1 },
    };
    const ended = tick(almost, 1);
    const snapshot = toCableSnapshot(ended);
    const score = createCableMission(1).score(ended);

    expect(ended.mission.clock).toBe(CABLE_MISSION_MAX_TICKS);
    expect(ended.mission.status).toBe("partial");
    expect(snapshot.phase).toBe("running");
    expect(snapshot.mission?.status).toBe("partial");
    expect(snapshot.metrics.repairedAnomalies).toBe(2);
    expect(score.components.find((item) => item.key === "repair")?.weight).toBe(0.15);
  });

  it("keeps an abort through recovery, even with enough repairs for success", () => {
    const base: CableMissionState = { ...deployed(), anomalies: repaired(3) };
    const away: CableMissionState = { ...base, rov: { ...base.rov, position: { x: 10, y: 12 } } };
    const aborted = applyCableAction(away, { type: "abort" });
    expect(aborted.mission.status).toBe("aborted");

    const home: CableMissionState = {
      ...aborted,
      rov: { ...aborted.rov, position: { x: 2.5, y: 12 } },
    };
    const recovered = stepCableMission(home);

    expect(recovered.rov.status).toBe("recovered");
    expect(recovered.mission.status).toBe("aborted");
    expect(toCableSnapshot(recovered).mission?.status).toBe("aborted");
  });

  it("fails when the ROV is lost, with precedence over abort and success", () => {
    const base: CableMissionState = { ...deployed(), anomalies: repaired(3) };
    const lost: CableMissionState = {
      ...base,
      rov: { ...base.rov, position: { x: 20, y: 12 }, battery: 0.01 },
      mission: { ...base.mission, status: "aborted" },
    };
    const ended = tick(lost, 1);

    expect(ended.rov.status).toBe("lost");
    expect(ended.mission.status).toBe("failed");
    expect(classifyMission(ended)).toBe("failed");
    expect(toCableSnapshot(ended).mission?.status).toBe("failed");
  });

  it("never exposes hidden anomalies on the end screen", () => {
    const recovered = applyCableAction(deployed(), { type: "recover" });
    const snapshot = toCableSnapshot(recovered);

    expect(snapshot.mission?.status).toBe("partial");
    expect(snapshot.mission?.contacts).toEqual([]);
    expect(snapshot.metrics.diagnosedAnomalies).toBe(0);
    expect(snapshot.metrics.repairedAnomalies).toBe(0);
  });
});
