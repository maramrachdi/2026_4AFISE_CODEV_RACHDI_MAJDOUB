import {
  CABLE_MISSION_MAX_TICKS,
  CAMERA_CONE_DEGREES,
  CAMERA_RANGE,
  MISSION_COST,
  RECOVER_RADIUS,
  REPAIR_RANGE,
  SONAR_COOLDOWN_TICKS,
  SONAR_COST,
  SONAR_RANGE,
  TETHER_RADIUS,
  type MissionMetrics,
  type SimulationSnapshot,
} from "@/domain";

/**
 * Presentation guidance derived from the read-only snapshot —
 * `docs/ARCHITECTURE.md` §6–7.
 *
 * Nothing here computes a score, a cost or a rule: the strings only describe
 * what the domain snapshot already reports (statuses, counters, cooldown,
 * battery) so the player knows what to do next. Hidden anomalies never appear
 * in a snapshot, so they can never leak through these hints.
 */

export type GuidanceTone = "info" | "action" | "warning" | "success";

export interface Objective {
  readonly id: "idle" | "start" | "deploy" | "scan" | "diagnose" | "repair" | "return" | "ended";
  readonly title: string;
  readonly detail: string;
  readonly keys: readonly string[];
  readonly tone: GuidanceTone;
}

export interface ControlState {
  readonly disabled: boolean;
  readonly reason: string | null;
}

export interface ControlStates {
  /** `F`: deploy while docked, recover while pilotable. */
  readonly primary: ControlState;
  /** Speed, light, repair arm and abort share the pilotable condition. */
  readonly pilot: ControlState;
  /** `Q`: sonar ping adds cooldown and battery checks. */
  readonly ping: ControlState;
}

export interface LegendItem {
  readonly key:
    | "rov"
    | "vessel"
    | "contactDetected"
    | "contactDiagnosed"
    | "contactRepaired"
    | "cablePending"
    | "cableInspected"
    | "hazard"
    | "current";
  readonly label: string;
}

export const LEGEND_ITEMS: readonly LegendItem[] = [
  { key: "rov", label: "ROV" },
  { key: "vessel", label: "Vessel / home" },
  { key: "contactDetected", label: "Contact · detected (id only)" },
  { key: "contactDiagnosed", label: "Contact · diagnosed (type + severity)" },
  { key: "contactRepaired", label: "Contact · repaired" },
  { key: "cablePending", label: "Cable · not inspected" },
  { key: "cableInspected", label: "Cable · inspected" },
  { key: "hazard", label: "Rock outcrop · hull hazard" },
  { key: "current", label: "Current zone · drift" },
];

export interface HowToStep {
  readonly keys: readonly string[];
  readonly title: string;
  readonly detail: string;
}

export const HOW_TO_PLAY_STEPS: readonly HowToStep[] = [
  {
    keys: ["P", "F"],
    title: "Start & deploy",
    detail: `Press P to start the clock, then F to deploy from the vessel — ${MISSION_COST} credits, once per mission.`,
  },
  {
    keys: ["WASD", "Shift"],
    title: "Pilot the ROV",
    detail: `Move with WASD or arrows, hold Shift to boost. Mind battery, the ${TETHER_RADIUS}-tile tether and the ${CABLE_MISSION_MAX_TICKS}-tick clock.`,
  },
  {
    keys: ["Q"],
    title: "Find contacts",
    detail: `Ping sonar with Q to reveal contacts within ${SONAR_RANGE} tiles (${SONAR_COST}% battery, ${SONAR_COOLDOWN_TICKS}-tick cooldown).`,
  },
  {
    keys: ["E"],
    title: "Diagnose",
    detail: `Get within ${CAMERA_RANGE} tiles, face the contact and switch on the light (E) to identify it in a ${CAMERA_CONE_DEGREES}° cone.`,
  },
  {
    keys: ["R"],
    title: "Repair",
    detail: `Stay within ${REPAIR_RANGE} tile and engage the repair arm (R); it drains battery and tool durability.`,
  },
  {
    keys: ["F"],
    title: "Recover & end",
    detail: `Return within ${RECOVER_RADIUS} tile of the vessel and press F to end the mission and bank the score. There is no recharge at sea.`,
  },
];

export const RECOVER_WARNING =
  "Recovering at the vessel ends the mission — there is no recharge.";

export function nextObjective(snapshot: SimulationSnapshot<MissionMetrics>): Objective {
  const mission = snapshot.mission;
  if (!mission) {
    return {
      id: "idle",
      title: "Waiting for the mission",
      detail: "No mission snapshot is available yet.",
      keys: [],
      tone: "info",
    };
  }
  const metrics = snapshot.metrics;
  const status = mission.status;

  if (
    snapshot.phase === "ended" ||
    status === "success" ||
    status === "partial" ||
    status === "aborted" ||
    status === "failed"
  ) {
    return {
      id: "ended",
      title: "Mission over — read the debrief",
      detail: "The result is frozen. Press Restart to replay the same seed.",
      keys: [],
      tone: status === "success" ? "success" : "warning",
    };
  }

  if (status === "planned" || mission.rov.status === "docked") {
    if (snapshot.phase === "briefing") {
      return {
        id: "start",
        title: "Start the mission, then deploy the ROV",
        detail: `Press P (or Start mission) to start the clock, then F to deploy — ${MISSION_COST} credits for one deployment.`,
        keys: ["P", "F"],
        tone: "action",
      };
    }
    return {
      id: "deploy",
      title: "Deploy the ROV",
      detail: `Press F to deploy from the vessel — ${MISSION_COST} credits, once per mission. There is no recharge.`,
      keys: ["F"],
      tone: "action",
    };
  }

  if (mission.rov.status === "returning") {
    return {
      id: "return",
      title: "Return to the vessel",
      detail: `Reach VESSEL · HOME: the mission ends as soon as the ROV is within ${RECOVER_RADIUS} tile, with no recharge.`,
      keys: ["WASD", "Shift"],
      tone: "warning",
    };
  }

  const detected = metrics.detectedAnomalies;
  const diagnosed = metrics.diagnosedAnomalies;
  const repaired = metrics.repairedAnomalies;
  const total = metrics.totalAnomalies;

  if (repaired >= total) {
    return {
      id: "return",
      title: "All contacts repaired — head home",
      detail: `Return to VESSEL · HOME and press F to recover; recovery ends the mission.`,
      keys: ["F"],
      tone: "success",
    };
  }
  if (detected > diagnosed) {
    return {
      id: "diagnose",
      title: "Diagnose a contact",
      detail: `Move next to a contact, face it and switch on the light (E): ${CAMERA_CONE_DEGREES}° cone, ${CAMERA_RANGE} tiles.`,
      keys: ["E"],
      tone: "action",
    };
  }
  if (diagnosed > repaired) {
    return {
      id: "repair",
      title: "Repair a diagnosed contact",
      detail: `Get within ${REPAIR_RANGE} tile and engage the repair arm (R); it drains battery and tool durability.`,
      keys: ["R"],
      tone: "action",
    };
  }
  return {
    id: "scan",
    title: "Ping sonar along the cable",
    detail: `Press Q to reveal contacts within ${SONAR_RANGE} tiles (${SONAR_COST}% battery), then sweep the cable with the light (E).`,
    keys: ["Q", "E"],
    tone: "action",
  };
}

export function controlStates(snapshot: SimulationSnapshot<MissionMetrics>): ControlStates {
  const mission = snapshot.mission;
  const ended = snapshot.phase === "ended";
  const rovStatus = mission?.rov.status ?? "docked";
  const pilotable =
    rovStatus === "deployed" || rovStatus === "active" || rovStatus === "returning";
  const endedReason = "Mission ended";
  const notDeployedReason = "Deploy the ROV first (F)";
  const restingReason = `ROV is ${rovStatus}`;

  const primary: ControlState = ended
    ? { disabled: true, reason: endedReason }
    : rovStatus === "docked" || pilotable
      ? { disabled: false, reason: null }
      : { disabled: true, reason: restingReason };

  const pilot: ControlState = ended
    ? { disabled: true, reason: endedReason }
    : pilotable
      ? { disabled: false, reason: null }
      : { disabled: true, reason: rovStatus === "docked" ? notDeployedReason : restingReason };

  let ping: ControlState;
  if (ended) {
    ping = { disabled: true, reason: endedReason };
  } else if (!pilotable) {
    ping = {
      disabled: true,
      reason: rovStatus === "docked" ? notDeployedReason : restingReason,
    };
  } else if ((mission?.rov.sonarCooldown ?? 0) > 0) {
    ping = { disabled: true, reason: `Cooling down (${mission?.rov.sonarCooldown} ticks)` };
  } else if (snapshot.metrics.battery < SONAR_COST) {
    ping = { disabled: true, reason: `Battery below ${SONAR_COST}% (sonar cost)` };
  } else {
    ping = { disabled: false, reason: null };
  }

  return { primary, pilot, ping };
}
