import { describe, expect, it } from "vitest";
import {
  MISSION_COST,
  SONAR_COST,
  createCableMission,
  createEngine,
  type MissionMetrics,
  type MissionSnapshot,
  type SimulationSnapshot,
} from "@/domain";
import {
  HOW_TO_PLAY_STEPS,
  LEGEND_ITEMS,
  RECOVER_WARNING,
  controlStates,
  nextObjective,
} from "@/ui/guidance";

/**
 * Presentation guidance — `docs/ARCHITECTURE.md` §6–7.
 *
 * Guidance only reads the snapshot the domain already exposes; these tests pin
 * the wording and ordering so the HUD hints stay deterministic and testable.
 */
function initialSnapshot(): SimulationSnapshot<MissionMetrics> {
  return createEngine(createCableMission(2026), { seed: 2026 }).snapshot();
}

function deployedSnapshot(): SimulationSnapshot<MissionMetrics> {
  const engine = createEngine(createCableMission(2026), { seed: 2026 });
  engine.dispatch({ type: "deploy" });
  return engine.tick();
}

function withMetrics(
  snapshot: SimulationSnapshot<MissionMetrics>,
  metrics: Partial<MissionMetrics>,
  rov: Partial<MissionSnapshot["rov"]> = {},
): SimulationSnapshot<MissionMetrics> {
  if (!snapshot.mission) {
    throw new Error("expected a mission snapshot");
  }
  return {
    ...snapshot,
    phase: "running",
    metrics: { ...snapshot.metrics, ...metrics },
    mission: {
      ...snapshot.mission,
      rov: { ...snapshot.mission.rov, ...rov },
    },
  };
}

describe("objective guidance", () => {
  it("walks the player from briefing to deployment", () => {
    const initial = initialSnapshot();
    expect(initial.phase).toBe("briefing");
    const start = nextObjective(initial);
    expect(start.id).toBe("start");
    expect(start.keys).toEqual(["P", "F"]);
    expect(start.detail).toContain(`${MISSION_COST} credits`);

    const ticking = createEngine(createCableMission(2026), { seed: 2026 });
    const afterTick = ticking.tick();
    expect(afterTick.phase).toBe("running");
    const deploy = nextObjective(afterTick);
    expect(deploy.id).toBe("deploy");
    expect(deploy.keys).toEqual(["F"]);
    expect(deploy.detail).toContain(`${MISSION_COST} credits`);
  });

  it("follows the revealed contact counters without reading hidden contacts", () => {
    const deployed = deployedSnapshot();
    const scan = nextObjective(withMetrics(deployed, { detectedAnomalies: 0 }));
    expect(scan.id).toBe("scan");
    expect(scan.keys).toEqual(["Q", "E"]);

    const diagnose = nextObjective(
      withMetrics(deployed, { detectedAnomalies: 2, diagnosedAnomalies: 0, repairedAnomalies: 0 }),
    );
    expect(diagnose.id).toBe("diagnose");
    expect(diagnose.keys).toEqual(["E"]);

    const repair = nextObjective(
      withMetrics(deployed, { detectedAnomalies: 1, diagnosedAnomalies: 1, repairedAnomalies: 0 }),
    );
    expect(repair.id).toBe("repair");
    expect(repair.keys).toEqual(["R"]);

    const allRepaired = nextObjective(
      withMetrics(deployed, { detectedAnomalies: 4, diagnosedAnomalies: 4, repairedAnomalies: 4 }),
    );
    expect(allRepaired.id).toBe("return");
    expect(allRepaired.tone).toBe("success");
  });

  it("asks for a return while the ROV is returning and closes on the debrief", () => {
    const deployed = deployedSnapshot();
    const returning = nextObjective(
      withMetrics(deployed, {}, { status: "returning" }),
    );
    expect(returning.id).toBe("return");
    expect(returning.tone).toBe("warning");

    const engine = createEngine(createCableMission(2026), { seed: 2026 });
    engine.dispatch({ type: "deploy" });
    engine.dispatch({ type: "recover" });
    const ended = engine.snapshot();
    expect(ended.phase).toBe("ended");
    const over = nextObjective(ended);
    expect(over.id).toBe("ended");
    expect(over.keys).toEqual([]);
  });

  it("stays quiet with no mission payload", () => {
    const empty = { ...initialSnapshot(), mission: undefined };
    const objective = nextObjective(empty);
    expect(objective.id).toBe("idle");
    expect(objective.keys).toEqual([]);
  });
});

describe("control guidance", () => {
  it("explains why pilot and sonar are disabled while docked", () => {
    const states = controlStates(initialSnapshot());
    expect(states.primary).toEqual({ disabled: false, reason: null });
    expect(states.pilot).toEqual({ disabled: true, reason: "Deploy the ROV first (F)" });
    expect(states.ping).toEqual({ disabled: true, reason: "Deploy the ROV first (F)" });
  });

  it("reports sonar cooldown and battery blockers once deployed", () => {
    const deployed = deployedSnapshot();
    expect(controlStates(deployed)).toEqual({
      primary: { disabled: false, reason: null },
      pilot: { disabled: false, reason: null },
      ping: { disabled: false, reason: null },
    });

    const cooling = withMetrics(deployed, {}, { sonarCooldown: 17 });
    expect(controlStates(cooling).ping).toEqual({
      disabled: true,
      reason: "Cooling down (17 ticks)",
    });

    const empty = withMetrics(deployed, { battery: SONAR_COST - 0.5 }, { sonarCooldown: 0 });
    expect(controlStates(empty).ping).toEqual({
      disabled: true,
      reason: `Battery below ${SONAR_COST}% (sonar cost)`,
    });
  });

  it("disables every control once the mission ended", () => {
    const engine = createEngine(createCableMission(2026), { seed: 2026 });
    engine.dispatch({ type: "deploy" });
    engine.dispatch({ type: "recover" });
    const states = controlStates(engine.snapshot());
    expect(states.primary).toEqual({ disabled: true, reason: "Mission ended" });
    expect(states.pilot).toEqual({ disabled: true, reason: "Mission ended" });
    expect(states.ping).toEqual({ disabled: true, reason: "Mission ended" });
  });
});

describe("onboarding copy", () => {
  it("lists every legend symbol exactly once", () => {
    const keys = LEGEND_ITEMS.map((item) => item.key);
    expect(keys).toHaveLength(9);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("covers every key in the how-to-play steps and warns about recovery", () => {
    const keys = HOW_TO_PLAY_STEPS.flatMap((step) => step.keys);
    for (const key of ["P", "F", "WASD", "Shift", "Q", "E", "R"]) {
      expect(keys).toContain(key);
    }
    expect(RECOVER_WARNING).toContain("ends the mission");
    expect(RECOVER_WARNING).toContain("no recharge");
  });
});
