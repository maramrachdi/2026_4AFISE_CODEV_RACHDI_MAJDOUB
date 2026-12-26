import { describe, expect, it } from "vitest";
import {
  ABORT_PENALTY,
  applyCableAction,
  CABLE_MISSION_MAX_TICKS,
  createCableMission,
  createCableMissionState,
  createEngine,
  DomainError,
  INITIAL_BUDGET,
  INITIAL_REPUTATION,
  MAX_REPUTATION_DELTA,
  MISSION_COST,
  MISSION_REWARD,
  MIN_REPUTATION_DELTA,
  missionPenalty,
  missionSettlement,
  scoreCableMission,
  stepCableMission,
  toCableSnapshot,
  withOutcome,
  type AnomalyState,
  type CableMissionState,
} from "@/domain";

function created(): CableMissionState {
  // Still water keeps movement and collision tests deterministic.
  return { ...createCableMissionState(1), currents: [] };
}

function deployed(): CableMissionState {
  return applyCableAction(created(), { type: "deploy" });
}

function withRepaired(state: CableMissionState, count: number): CableMissionState {
  return {
    ...state,
    anomalies: state.anomalies.map((anomaly, index): AnomalyState =>
      index < count ? { ...anomaly, status: "repaired" } : anomaly,
    ),
  };
}

function recover(state: CableMissionState): CableMissionState {
  return applyCableAction(state, { type: "recover" });
}

describe("company budget and constraint C10", () => {
  it("starts with the documented company values", () => {
    const snapshot = toCableSnapshot(created());

    expect(snapshot.metrics.budget).toBe(INITIAL_BUDGET);
    expect(snapshot.metrics.reputation).toBe(INITIAL_REPUTATION);
  });

  it("debits the operating cost when accepting the mission", () => {
    const state = deployed();

    expect(state.company.budget).toBe(INITIAL_BUDGET - MISSION_COST);
    expect(toCableSnapshot(state).metrics.budget).toBe(INITIAL_BUDGET - MISSION_COST);
  });

  it("refuses to deploy when the budget is below the operating cost", () => {
    const broke: CableMissionState = {
      ...created(),
      company: { budget: MISSION_COST - 1, reputation: INITIAL_REPUTATION },
    };

    expect(() => applyCableAction(broke, { type: "deploy" })).toThrow(DomainError);
    expect(broke.rov.status).toBe("docked");
    expect(broke.company.budget).toBe(MISSION_COST - 1);
  });

  it("allows deployment with exactly the operating cost", () => {
    const exact: CableMissionState = {
      ...created(),
      company: { budget: MISSION_COST, reputation: INITIAL_REPUTATION },
    };
    const state = applyCableAction(exact, { type: "deploy" });

    expect(state.company.budget).toBe(0);
  });
});

describe("score penalty (DOMAIN_MODEL §9)", () => {
  it("penalises every unrepaired anomaly, hull damage and abort", () => {
    const base = withRepaired(deployed(), 2);
    const damaged: CableMissionState = { ...base, hullDamage: 10 };

    expect(missionPenalty(base)).toBe(20);
    expect(missionPenalty(damaged)).toBe(25);

    const aborted = applyCableAction(
      { ...damaged, rov: { ...damaged.rov, position: { x: 10, y: 12 } } },
      { type: "abort" },
    );
    expect(missionPenalty(aborted)).toBe(25 + ABORT_PENALTY);
  });

  it("clamps the final score to [0, 100] and rounds to two decimals", () => {
    const zeroBase = createCableMission(1).score(created());
    expect(zeroBase.base).toBeGreaterThan(0);
    expect(zeroBase.penalty).toBe(40);
    expect(zeroBase.total).toBe(0);

    const perfect: CableMissionState = {
      ...withRepaired(deployed(), 4),
      cable: deployed().cable.map((segment) => ({ ...segment, inspected: true })),
      hullDamage: 0,
    };
    const breakdown = scoreCableMission(perfect);

    expect(breakdown.penalty).toBe(0);
    expect(breakdown.total).toBeLessThanOrEqual(100);
    expect(breakdown.total).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(breakdown.total * 100)).toBe(true);
  });

  it("settles the PRD §9 penalty chain (base 74.50, penalty 25 → 49.50)", () => {
    const base = deployed();
    // 10/12 coverage (25) + 1.00 detection (25) + 0.75 diagnosis (15)
    // + 0.50 repair (7.5) + 0.20 efficiency (2) = 74.50 base.
    const worked: CableMissionState = {
      ...withRepaired(base, 2),
      cable: base.cable.map((segment, index) => ({
        ...segment,
        inspected: index < 10,
      })),
      anomalies: base.anomalies.map((anomaly, index) =>
        index < 2
          ? { ...anomaly, status: "repaired" as const }
          : index < 3
            ? { ...anomaly, status: "diagnosed" as const }
            : { ...anomaly, status: "detected" as const },
      ),
      rov: { ...base.rov, battery: 40 },
      hullDamage: 10,
      mission: { ...base.mission, clock: CABLE_MISSION_MAX_TICKS, status: "partial" },
    };

    const settlement = missionSettlement(worked);

    expect(settlement.base).toBe(74.5);
    expect(settlement.penalty).toBe(25);
    expect(settlement.score).toBe(49.5);
    expect(settlement.payout).toBe(2475);
    expect(settlement.net).toBe(1675);
    expect(settlement.reputationDelta).toBe(0);
    expect(settlement.missedAnomalies).toBe(2);
    expect(settlement.hullDamage).toBe(10);
  });
});

describe("terminal settlement (ADR 011)", () => {
  it("pays out, updates reputation and freezes the result on success", () => {
    const terminal = recover(withRepaired(deployed(), 3));
    const snapshot = toCableSnapshot(terminal);
    const result = snapshot.mission?.result;

    expect(terminal.mission.status).toBe("success");
    expect(result).toBeDefined();
    if (!result) {
      throw new Error("terminal snapshot is missing its result");
    }
    expect(result.score).toBe(scoreCableMission(terminal).total);
    expect(result.payout).toBe(Math.round((MISSION_REWARD * result.score) / 100));
    expect(result.net).toBe(result.payout - MISSION_COST);
    const expectedDelta =
      Math.min(
        MAX_REPUTATION_DELTA,
        Math.max(MIN_REPUTATION_DELTA, Math.round((result.score - 50) / 10)),
      ) || 0; // normalise -0 from Math.round of a small negative score offset
    expect(result.reputationDelta).toBe(expectedDelta);
    expect(snapshot.metrics.budget).toBe(INITIAL_BUDGET - MISSION_COST + result.payout);
    expect(snapshot.metrics.reputation).toBe(INITIAL_REPUTATION + result.reputationDelta);
  });

  it("gives no payout and -5 reputation when the ROV is lost", () => {
    const base = withRepaired(deployed(), 3);
    const lost: CableMissionState = {
      ...base,
      rov: { ...base.rov, position: { x: 20, y: 12 }, battery: 0.01 },
      mission: { ...base.mission, status: "aborted" },
    };
    const ended = stepCableMission(lost);
    const result = toCableSnapshot(ended).mission?.result;

    expect(ended.rov.status).toBe("lost");
    expect(ended.mission.status).toBe("failed");
    expect(result?.payout).toBe(0);
    expect(result?.net).toBe(-MISSION_COST);
    expect(result?.reputationDelta).toBe(MIN_REPUTATION_DELTA);
    expect(toCableSnapshot(ended).metrics.budget).toBe(INITIAL_BUDGET - MISSION_COST);
    expect(toCableSnapshot(ended).metrics.reputation).toBe(
      INITIAL_REPUTATION + MIN_REPUTATION_DELTA,
    );
  });

  it("counts the abort penalty on an aborted recovery", () => {
    const base = withRepaired(deployed(), 3);
    const away: CableMissionState = { ...base, rov: { ...base.rov, position: { x: 10, y: 12 } } };
    const aborted = applyCableAction(away, { type: "abort" });
    const home: CableMissionState = {
      ...aborted,
      rov: { ...aborted.rov, position: { x: 2.5, y: 12 } },
    };
    const ended = stepCableMission(home);
    const result = toCableSnapshot(ended).mission?.result;

    expect(ended.mission.status).toBe("aborted");
    expect(result?.aborted).toBe(true);
    expect(result?.penalty).toBe(ABORT_PENALTY + 10);
  });

  it("settles once at the deadline and is idempotent", () => {
    const base = deployed();
    const almost: CableMissionState = {
      ...base,
      mission: { ...base.mission, clock: CABLE_MISSION_MAX_TICKS - 1 },
    };
    const ended = stepCableMission(almost);
    const again = withOutcome(ended);
    const onceMore = stepCableMission(again);
    const snapshot = toCableSnapshot(ended);

    expect(ended.mission.status).toBe("partial");
    expect(snapshot.mission?.result?.penalty).toBe(40);
    expect(again).toEqual(ended);
    expect(onceMore).toEqual(ended);
    expect(createCableMission(1).score(ended)).toEqual(createCableMission(1).score(again));
  });

  it("never leaks hidden anomalies through the result", () => {
    const snapshot = toCableSnapshot(recover(deployed()));
    const result = snapshot.mission?.result;

    expect(snapshot.mission?.contacts).toEqual([]);
    expect(result?.missedAnomalies).toBe(4);
    expect(result).not.toHaveProperty("anomalies");
    expect(result).not.toHaveProperty("contacts");
  });

  it("accumulates only hull points actually lost to structures", () => {
    const base = deployed();
    // Structure at (8.9, 5.5) region; approach it from outside with hull 5.
    const near: CableMissionState = {
      ...applyCableAction(base, { type: "move", payload: { x: 1, y: 0 } }),
      rov: { ...base.rov, hull: 5, position: { x: 8.9, y: 5.5 } },
    };
    const collided = stepCableMission(near);

    expect(collided.rov.hull).toBe(0);
    expect(collided.hullDamage).toBe(5);
    expect(collided.mission.status).toBe("failed");
    expect(toCableSnapshot(collided).mission?.result?.hullDamage).toBe(5);
  });

  it("replays identical settlements for the same seed and intents", () => {
    const play = () => {
      const engine = createEngine(createCableMission(7), { seed: 7 });
      engine.dispatch({ type: "deploy" });
      engine.dispatch({ type: "move", payload: { x: 1, y: 0 } });
      for (let index = 0; index < 300; index += 1) {
        if (engine.snapshot().phase === "ended") {
          break;
        }
        engine.tick();
      }
      return { snapshot: engine.snapshot(), score: engine.score() };
    };

    expect(play()).toEqual(play());
  });
});
