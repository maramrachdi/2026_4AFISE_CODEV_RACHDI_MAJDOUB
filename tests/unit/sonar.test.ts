import { describe, expect, it } from "vitest";
import {
  applyCableAction,
  createCableMissionState,
  DomainError,
  SONAR_COOLDOWN_TICKS,
  stepCableMission,
  toCableSnapshot,
  type AnomalyState,
  type CableMissionState,
} from "@/domain";

function deployed(overrides: Partial<CableMissionState["rov"]> = {}): CableMissionState {
  const still: CableMissionState = { ...createCableMissionState(1), currents: [] };
  const state = applyCableAction(still, { type: "deploy" });
  return { ...state, rov: { ...state.rov, ...overrides } };
}

function firstAnomaly(state: CableMissionState): AnomalyState {
  const [anomaly] = state.anomalies;
  if (!anomaly) {
    throw new Error("the mission generated no anomaly");
  }
  return anomaly;
}

function pingAndTick(state: CableMissionState): CableMissionState {
  return stepCableMission(applyCableAction(state, { type: "ping" }));
}

describe("sonar", () => {
  it("reveals a hidden anomaly inside the 6-tile radius", () => {
    const state = deployed();
    const anomaly = firstAnomaly(state);
    const next = pingAndTick({
      ...state,
      rov: { ...state.rov, position: { ...anomaly.position } },
    });

    expect(next.anomalies.find((item) => item.id === anomaly.id)?.status).toBe("detected");
  });

  it("reveals at exactly 6 tiles and not at 6.1", () => {
    const state = deployed();
    const anomaly = firstAnomaly(state);

    const atEdge = pingAndTick({
      ...state,
      rov: { ...state.rov, position: { x: anomaly.position.x + 6, y: anomaly.position.y } },
    });
    expect(atEdge.anomalies.find((item) => item.id === anomaly.id)?.status).toBe("detected");

    const outside = pingAndTick({
      ...state,
      rov: { ...state.rov, position: { x: anomaly.position.x + 6.1, y: anomaly.position.y } },
    });
    expect(outside.anomalies.find((item) => item.id === anomaly.id)?.status).toBe("hidden");
  });

  it("costs 2 % battery for the ping tick", () => {
    // 0.05 idle + 2 sonar.
    expect(pingAndTick(deployed()).rov.battery).toBeCloseTo(97.95, 10);
  });

  it("does not charge the sonar twice for one ping", () => {
    const once = pingAndTick(deployed());
    const twice = stepCableMission(once);

    expect(twice.rov.battery).toBeCloseTo(once.rov.battery - 0.05, 10);
  });

  it("refuses a second ping during the 20-tick cooldown", () => {
    const pinged = pingAndTick(deployed());

    expect(pinged.rov.sonarCooldown).toBe(SONAR_COOLDOWN_TICKS);
    expect(() => applyCableAction(pinged, { type: "ping" })).toThrow(DomainError);

    let cooling = pinged;
    for (let index = 0; index < SONAR_COOLDOWN_TICKS - 1; index += 1) {
      cooling = stepCableMission(cooling);
    }
    expect(cooling.rov.sonarCooldown).toBe(1);
    expect(() => applyCableAction(cooling, { type: "ping" })).toThrow(DomainError);

    const ready = stepCableMission(cooling);
    expect(ready.rov.sonarCooldown).toBe(0);
    expect(() => applyCableAction(ready, { type: "ping" })).not.toThrow();
  });

  it("refuses to ping without the 2 % battery", () => {
    expect(() => applyCableAction(deployed({ battery: 1.5 }), { type: "ping" })).toThrow(DomainError);
  });

  it("publishes contacts by position only, and never hidden anomalies", () => {
    const state = deployed();
    const snapshot = toCableSnapshot(
      pingAndTick({ ...state, rov: { ...state.rov, position: { ...firstAnomaly(state).position } } }),
    );
    const contact = snapshot.mission?.contacts[0];

    expect(snapshot.mission?.contacts.length).toBe(snapshot.metrics.detectedAnomalies);
    expect(contact).toBeDefined();
    expect(Object.keys(contact ?? {}).sort()).toEqual(["id", "status", "x", "y"]);
    expect(contact?.status).toBe("detected");
  });
});