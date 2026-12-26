import { describe, expect, it } from "vitest";
import {
  CABLE_MISSION_MAX_TICKS,
  createCableMission,
  createEngine,
  DomainError,
  SONAR_COOLDOWN_TICKS,
  type CableMissionState,
  type DomainAction,
  type Engine,
  type MissionMetrics,
  type MissionSnapshot,
  type SimulationSnapshot,
} from "@/domain";

type Snapshot = SimulationSnapshot<MissionMetrics>;

type Step = { readonly action: DomainAction } | { readonly ticks: number };

interface Run {
  readonly engine: Engine<CableMissionState, MissionMetrics>;
  readonly history: readonly Snapshot[];
}

/**
 * Full mission loop — M3 UI slice (#18).
 *
 * The engine drives the real M-01 scenario, not the removed scaffold: the same
 * seed and the same intent script must replay identical snapshots, and every
 * published metric must stay inside its documented constraint.
 */
function play(seed: number, steps: readonly Step[]): Run {
  const engine = createEngine(createCableMission(seed), { seed });
  const history: Snapshot[] = [engine.snapshot()];

  for (const step of steps) {
    if (engine.snapshot().phase === "ended") {
      break;
    }
    if ("action" in step) {
      history.push(engine.dispatch(step.action));
      continue;
    }
    for (let index = 0; index < step.ticks; index += 1) {
      if (engine.snapshot().phase === "ended") {
        break;
      }
      history.push(engine.tick());
    }
  }

  return { engine, history };
}

function missionOf(snapshot: Snapshot): MissionSnapshot {
  const mission = snapshot.mission;
  if (!mission) {
    throw new Error("cable mission snapshot is missing its mission payload");
  }
  return mission;
}

const SCRIPT: readonly Step[] = [
  { action: { type: "deploy" } },
  { action: { type: "move", payload: { x: 1, y: 0 } } },
  { ticks: 20 },
  { action: { type: "ping" } },
  { ticks: 10 },
];

describe("full game loop", () => {
  it("replays the same run for the same seed and intents", () => {
    const first = play(7, SCRIPT);
    const second = play(7, SCRIPT);

    expect(second.history).toEqual(first.history);
  });

  it("ends the session within the tick budget", () => {
    const { history } = play(7, [
      { action: { type: "deploy" } },
      { ticks: CABLE_MISSION_MAX_TICKS },
    ]);
    const last = history[history.length - 1];
    if (!last) {
      throw new Error("run produced no snapshots");
    }

    expect(last.phase).toBe("ended");
    expect(last.tick).toBeLessThanOrEqual(CABLE_MISSION_MAX_TICKS);
    expect(missionOf(last).clock).toBeLessThanOrEqual(missionOf(last).deadline);
  });

  it("refuses to keep playing after the session ended", () => {
    const { engine } = play(7, [
      { action: { type: "deploy" } },
      { ticks: CABLE_MISSION_MAX_TICKS },
    ]);

    expect(engine.snapshot().phase).toBe("ended");
    expect(() => engine.tick()).toThrow(DomainError);
    expect(() => engine.dispatch({ type: "recover" })).toThrow(DomainError);
  });

  it("keeps every metric inside its domain constraints", () => {
    const { history } = play(11, [
      { action: { type: "deploy" } },
      { action: { type: "move", payload: { x: 1, y: 1 } } },
      { ticks: CABLE_MISSION_MAX_TICKS },
    ]);

    for (const snapshot of history) {
      const metrics = snapshot.metrics;

      expect(Number.isFinite(metrics.battery)).toBe(true);
      expect(metrics.battery).toBeGreaterThanOrEqual(0);
      expect(metrics.battery).toBeLessThanOrEqual(100);
      expect(metrics.hull).toBeGreaterThanOrEqual(0);
      expect(metrics.hull).toBeLessThanOrEqual(100);
      expect(metrics.tool).toBeGreaterThanOrEqual(0);
      expect(metrics.tool).toBeLessThanOrEqual(100);
      expect(metrics.inspectedSegments).toBeGreaterThanOrEqual(0);
      expect(metrics.inspectedSegments).toBeLessThanOrEqual(metrics.totalSegments);
      expect(metrics.detectedAnomalies).toBeGreaterThanOrEqual(0);
      expect(metrics.detectedAnomalies).toBeLessThanOrEqual(metrics.totalAnomalies);
      expect(metrics.clock).toBeGreaterThanOrEqual(0);
      expect(metrics.clock).toBeLessThanOrEqual(missionOf(snapshot).deadline);
    }
  });

  it("starts the clock and the battery drain after deployment", () => {
    const { history } = play(3, [
      { action: { type: "deploy" } },
      { action: { type: "move", payload: { x: 1, y: 0 } } },
      { ticks: 10 },
    ]);
    const deployed = history[1];
    const afterTen = history[history.length - 1];
    if (!deployed || !afterTen) {
      throw new Error("run produced too few snapshots");
    }

    expect(missionOf(deployed).rov.status).toBe("deployed");
    expect(afterTen.metrics.battery).toBeLessThan(100);
    expect(afterTen.metrics.clock).toBe(10);
    expect(missionOf(afterTen).rov.x).toBeGreaterThan(missionOf(deployed).rov.x);
  });

  it("charges a sonar ping and starts its cooldown", () => {
    const { history } = play(7, [
      { action: { type: "deploy" } },
      { action: { type: "ping" } },
      { ticks: 1 },
    ]);
    const afterPing = history[history.length - 1];
    if (!afterPing) {
      throw new Error("run produced no snapshots");
    }

    expect(afterPing.metrics.battery).toBeLessThan(100);
    expect(missionOf(afterPing).rov.sonarCooldown).toBe(SONAR_COOLDOWN_TICKS);
  });

  it("exposes a stable score for a finished session", () => {
    const { engine } = play(7, [
      { action: { type: "deploy" } },
      { ticks: CABLE_MISSION_MAX_TICKS },
    ]);

    const first = engine.score();
    const second = engine.score();

    expect(second).toEqual(first);
    expect(first.total).toBeGreaterThanOrEqual(0);
    expect(first.total).toBeLessThanOrEqual(100);
  });
});
