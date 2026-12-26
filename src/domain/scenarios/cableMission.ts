import { DomainError } from "../errors";
import { createRandomSource } from "../random";
import { clamp, weightedScore } from "../scoring";
import type {
  AnomalyType,
  ContactSnapshot,
  MissionMetrics,
  MissionResultSnapshot,
  MissionSnapshot,
  MissionStatus,
  RovStatus,
  SpeedMode,
  Vec2,
} from "../snapshot";
import type { DomainAction, DomainRules, ScoreBreakdown, SimulationSnapshot, TickContext } from "../types";
import {
  CABLE_SEGMENTS,
  CABLE_Y,
  MAP_COLUMNS,
  MAP_ROWS,
  ROV_DEPTH_RATING,
  STRUCTURES,
  TETHER_RADIUS,
  TILE_SIZE,
  VESSEL,
  createCurrentZones,
  currentAt,
  depthAt,
  distance,
  distanceToSegment,
  isInsideMap,
  isStructure,
  segmentCenter,
  segmentEndX,
  segmentStartX,
  type CurrentZone,
  type Rect,
} from "../world";

/**
 * M-01 — cable inspection (`docs/PRD.md` §5), M5 slice: company economy, score
 * penalties, payout and reputation on top of the M4 diagnosis/repair/outcome
 * rules (see ADR 011).
 *
 * Deliberately out of scope: the debrief UI, HUD wiring, a second mission type,
 * shop/upgrades, accounts or persistence (`PRD.md` §11).
 */

export const CABLE_MISSION_ID = "ocean-tech/m01-cable-inspection";
export const CABLE_MISSION_MAX_TICKS = 600;
export const MISSION_REWARD = 5000;
export const MISSION_COST = 800;
export const INITIAL_BUDGET = 12000;
export const INITIAL_REPUTATION = 50;
export const PENALTY_PER_MISSED_ANOMALY = 10;
export const PENALTY_PER_HULL_DAMAGE = 0.5;
export const ABORT_PENALTY = 15;
export const REPUTATION_NEUTRAL_SCORE = 50;
export const REPUTATION_DIVISOR = 10;
export const MIN_REPUTATION_DELTA = -5;
export const MAX_REPUTATION_DELTA = 5;

export const ANOMALY_COUNT = 4;
export const SONAR_RANGE = 6;
export const SONAR_COST = 2;
export const SONAR_COOLDOWN_TICKS = 20;
export const CAMERA_CONE_DEGREES = 90;
export const CAMERA_RANGE = 2.5;
export const INSPECTION_RANGE = 2;
export const INSPECTION_TICKS = 5;
export const DIAGNOSIS_TICKS = 3;
export const REPAIR_RANGE = 1;
export const REPAIR_TICKS_PER_SEVERITY = 10;
export const REPAIR_TOOL_WEAR_PER_SEVERITY = 5;
export const REPAIR_BATTERY_DRAIN = 0.8;
export const SUCCESS_REPAIR_RATIO = 0.75;
export const LIGHT_DRAIN = 0.2;
export const IDLE_DRAIN = 0.05;
export const STRUCTURE_HULL_DAMAGE = 10;
export const RECOVER_RADIUS = 1;

/** `PRD.md` §8.2: eco 1.0, normal 2.0, boost 3.5 tiles/s at a 10 Hz tick. */
export const SPEED_TILES_PER_SECOND: Readonly<Record<SpeedMode, number>> = {
  eco: 1,
  normal: 2,
  boost: 3.5,
};

const TICKS_PER_SECOND = 10;
const ANOMALY_TYPES: readonly AnomalyType[] = ["corrosion", "crack", "abrasion"];
const DOCKED: RovStatus = "docked";

export interface AnomalyState {
  readonly id: string;
  readonly segmentIndex: number;
  readonly type: AnomalyType;
  readonly severity: number;
  readonly position: Vec2;
  readonly status: "hidden" | "detected" | "diagnosed" | "repaired";
  /** Consecutive camera ticks inside the cone (DOMAIN_MODEL §6.3). */
  readonly diagnosisProgress: number;
  /** Ticks of arm work already done (DOMAIN_MODEL §6.4). */
  readonly repairProgress: number;
}

export interface CableSegmentState {
  readonly index: number;
  readonly inspected: boolean;
  /** Consecutive ticks spent in camera range (DOMAIN_MODEL §6.3). */
  readonly inspectionTicks: number;
}

export interface Intents {
  /** Held direction, each component in `-1..1`; `(0, 0)` means no thrust. */
  readonly move: Vec2;
  readonly ping: boolean;
  /** At most one arm target progresses per tick (C7); `null` means idle. */
  readonly repairTargetId: string | null;
}

export interface RovState {
  readonly position: Vec2;
  readonly heading: Vec2;
  readonly battery: number;
  readonly hull: number;
  readonly tool: number;
  readonly speedMode: SpeedMode;
  readonly status: RovStatus;
  readonly depthRating: number;
  readonly cameraOn: boolean;
  readonly sonarCooldown: number;
}

export interface MissionStateMeta {
  readonly id: string;
  readonly status: MissionStatus;
  readonly clock: number;
  readonly deadline: number;
  readonly reward: number;
  readonly cost: number;
}

export interface CompanyState {
  readonly budget: number;
  readonly reputation: number;
}

export interface CableMissionState {
  readonly rov: RovState;
  readonly intents: Intents;
  readonly cable: readonly CableSegmentState[];
  readonly anomalies: readonly AnomalyState[];
  readonly currents: readonly CurrentZone[];
  readonly structures: readonly Rect[];
  readonly mission: MissionStateMeta;
  readonly company: CompanyState;
  /** Accumulated hull points actually lost to structure collisions (C9, §9). */
  readonly hullDamage: number;
  /** Frozen economic settlement, set once at the terminal tick (ADR 011). */
  readonly result: MissionResultSnapshot | null;
}

function initialRov(): RovState {
  return {
    position: { x: VESSEL.x, y: VESSEL.y },
    heading: { x: 1, y: 0 },
    battery: 100,
    hull: 100,
    tool: 100,
    speedMode: "normal",
    status: DOCKED,
    depthRating: ROV_DEPTH_RATING,
    cameraOn: false,
    sonarCooldown: 0,
  };
}

function initialSegments(): readonly CableSegmentState[] {
  return Array.from({ length: CABLE_SEGMENTS }, (_, index) => ({
    index,
    inspected: false,
    inspectionTicks: 0,
  }));
}

function pickAnomalyType(random: () => number): AnomalyType {
  const type = ANOMALY_TYPES[Math.floor(random() * ANOMALY_TYPES.length)];
  if (!type) {
    throw new DomainError("anomaly type draw fell outside the documented types");
  }
  return type;
}

/**
 * Four distinct segments, then types, then severities — the documented draw
 * order of `DOMAIN_MODEL` §10. Draws happen once, at generation, never in a tick.
 */
function createAnomalies(random: () => number): readonly AnomalyState[] {
  const pool = Array.from({ length: CABLE_SEGMENTS }, (_, index) => index);
  const segments: number[] = [];

  for (let index = 0; index < ANOMALY_COUNT; index += 1) {
    const draw = Math.floor(random() * pool.length);
    const segment = pool[draw];
    if (segment === undefined) {
      throw new DomainError("anomaly generation exhausted the segment pool");
    }
    pool.splice(draw, 1);
    segments.push(segment);
  }

  return segments.map((segmentIndex, index) => ({
    id: `A${index + 1}`,
    segmentIndex,
    type: pickAnomalyType(random),
    severity: 1 + Math.floor(random() * 3),
    position: segmentCenter(segmentIndex),
    status: "hidden",
    diagnosisProgress: 0,
    repairProgress: 0,
  }));
}

/** Builds the seeded M-01 world without any engine: used by the factory and tests. */
export function createCableMissionState(seed: number): CableMissionState {
  const random = createRandomSource(seed);

  return {
    rov: initialRov(),
    intents: { move: { x: 0, y: 0 }, ping: false, repairTargetId: null },
    cable: initialSegments(),
    anomalies: createAnomalies(random),
    currents: createCurrentZones(random),
    structures: STRUCTURES.map((rect) => ({ ...rect })),
    mission: {
      id: CABLE_MISSION_ID,
      status: "planned",
      clock: 0,
      deadline: CABLE_MISSION_MAX_TICKS,
      reward: MISSION_REWARD,
      cost: MISSION_COST,
    },
    company: { budget: INITIAL_BUDGET, reputation: INITIAL_REPUTATION },
    hullDamage: 0,
    result: null,
  };
}

function assertNoPayload(action: DomainAction): void {
  if (action.payload !== undefined) {
    throw new DomainError(`action "${action.type}" does not accept a payload`);
  }
}

function requirePayload(action: DomainAction): Readonly<Record<string, number>> {
  if (!action.payload) {
    throw new DomainError(`action "${action.type}" requires a payload`);
  }
  return action.payload;
}

function isDirectionComponent(value: number): boolean {
  return value === -1 || value === 0 || value === 1;
}

function readMove(action: DomainAction): Vec2 {
  const payload = requirePayload(action);
  const { x, y } = payload;
  if (x === undefined || y === undefined) {
    throw new DomainError('action "move" requires payload { x, y }');
  }
  if (!isDirectionComponent(x) || !isDirectionComponent(y)) {
    throw new DomainError("move components must be -1, 0 or 1");
  }
  return { x, y };
}

function readSpeedMode(action: DomainAction): SpeedMode {
  const speed = requirePayload(action).speed;
  switch (speed) {
    case 0:
      return "eco";
    case 1:
      return "normal";
    case 2:
      return "boost";
    default:
      throw new DomainError('action "setSpeed" requires payload { speed: 0 | 1 | 2 }');
  }
}

function requirePilotable(rov: RovState, action: string): void {
  if (rov.status === DOCKED) {
    throw new DomainError(`cannot ${action} while docked: deploy the ROV first`);
  }
  if (rov.status === "recovered" || rov.status === "lost") {
    throw new DomainError(`cannot ${action} while the ROV is ${rov.status}`);
  }
}

/** Mutating levers — `PRD.md` §6 intents; raw key events never reach the domain. */
export function applyCableAction(state: CableMissionState, action: DomainAction): CableMissionState {
  switch (action.type) {
    case "deploy": {
      assertNoPayload(action);
      if (state.rov.status !== DOCKED) {
        throw new DomainError(`cannot deploy while the ROV is ${state.rov.status}`);
      }
      // Accepting the mission debits the operating cost (DOMAIN_MODEL §8, C10).
      if (state.company.budget < state.mission.cost) {
        throw new DomainError(
          `budget ${state.company.budget} is below the operating cost ${state.mission.cost} (constraint C10)`,
        );
      }
      return {
        ...state,
        company: { ...state.company, budget: state.company.budget - state.mission.cost },
        rov: { ...state.rov, status: "deployed", position: { ...VESSEL } },
        mission: { ...state.mission, status: "active" },
      };
    }

    case "recover": {
      assertNoPayload(action);
      requirePilotable(state.rov, "recover");
      const atVessel = distance(state.rov.position, VESSEL) <= RECOVER_RADIUS;
      return withOutcome({
        ...state,
        rov: { ...state.rov, status: atVessel ? "recovered" : "returning" },
      });
    }

    case "abort": {
      assertNoPayload(action);
      requirePilotable(state.rov, "abort");
      return {
        ...state,
        rov: { ...state.rov, status: "returning" },
        mission: { ...state.mission, status: "aborted" },
      };
    }

    case "move": {
      const move = readMove(action);
      requirePilotable(state.rov, "move");
      return { ...state, intents: { ...state.intents, move } };
    }

    case "setSpeed": {
      const speedMode = readSpeedMode(action);
      requirePilotable(state.rov, "change speed");
      return { ...state, rov: { ...state.rov, speedMode } };
    }

    case "ping": {
      assertNoPayload(action);
      requirePilotable(state.rov, "ping");
      if (state.rov.sonarCooldown > 0) {
        throw new DomainError(`sonar is cooling down for ${state.rov.sonarCooldown} more ticks`);
      }
      if (state.rov.battery < SONAR_COST) {
        throw new DomainError(`sonar needs ${SONAR_COST} battery`);
      }
      return { ...state, intents: { ...state.intents, ping: true } };
    }

    case "toggleCamera": {
      assertNoPayload(action);
      requirePilotable(state.rov, "use the camera");
      return { ...state, rov: { ...state.rov, cameraOn: !state.rov.cameraOn } };
    }

    case "repair": {
      assertNoPayload(action);
      requirePilotable(state.rov, "repair");
      if (state.intents.repairTargetId !== null) {
        throw new DomainError("a repair is already in progress (constraint C7)");
      }
      const target = nearestRepairable(state);
      if (!target) {
        throw new DomainError(
          "repair needs a diagnosed anomaly within 1 tile and tool >= 5 x severity",
        );
      }
      return { ...state, intents: { ...state.intents, repairTargetId: target.id } };
    }

    default:
      throw new DomainError(`unknown action: ${action.type}`);
  }
}
interface MoveOutcome {
  readonly rov: RovState;
  readonly hullDamage: number;
  readonly moved: boolean;
}

function isNavigable(point: Vec2, depthRating: number): boolean {
  if (!isInsideMap(point)) {
    return false;
  }
  if (depthAt(point.y) > depthRating) {
    return false;
  }
  return distance(point, VESSEL) <= TETHER_RADIUS;
}

/** Movement drain: `0.2 %` per tile/s of the active speed mode (0.2 / 0.4 / 0.7). */
export function movementDrain(mode: SpeedMode): number {
  return LIGHT_DRAIN * SPEED_TILES_PER_SECOND[mode];
}

/** Drift then movement, axis by axis, with tether/depth/bounds/collision checks. */
function advanceRov(state: CableMissionState): MoveOutcome {
  const { rov, intents } = state;
  const input = intents.move;
  const drift = currentAt(rov.position, state.currents);
  const stepLength = SPEED_TILES_PER_SECOND[rov.speedMode] / TICKS_PER_SECOND;
  const magnitude = Math.hypot(input.x, input.y);
  const deltaX = magnitude > 0 ? (input.x / magnitude) * stepLength : 0;
  const deltaY = magnitude > 0 ? (input.y / magnitude) * stepLength : 0;
  const heading: Vec2 =
    magnitude > 0 ? { x: input.x / magnitude, y: input.y / magnitude } : rov.heading;

  const targetX = rov.position.x + deltaX + drift.x;
  const targetY = rov.position.y + deltaY + drift.y;

  let nextX = rov.position.x;
  let nextY = rov.position.y;
  let hullDamage = 0;

  // Each axis is resolved on its own: a blocked axis does not cancel the other
  // (constraint C2 — "the move is rejected on that axis").
  const xCandidate: Vec2 = { x: targetX, y: nextY };
  if (isNavigable(xCandidate, rov.depthRating)) {
    if (isStructure(xCandidate)) {
      hullDamage = STRUCTURE_HULL_DAMAGE;
    } else {
      nextX = targetX;
    }
  }

  const yCandidate: Vec2 = { x: nextX, y: targetY };
  if (isNavigable(yCandidate, rov.depthRating)) {
    if (isStructure(yCandidate)) {
      hullDamage = STRUCTURE_HULL_DAMAGE;
    } else {
      nextY = targetY;
    }
  }

  const moved = nextX !== rov.position.x || nextY !== rov.position.y;

  return {
    rov: { ...rov, position: { x: nextX, y: nextY }, heading },
    hullDamage,
    moved,
  };
}

/** Hidden anomalies within sonar range become contacts (DOMAIN_MODEL §6.2). */
function revealContacts(anomalies: readonly AnomalyState[], from: Vec2): readonly AnomalyState[] {
  return anomalies.map((anomaly) => {
    const inRange = distance(anomaly.position, from) <= SONAR_RANGE;
    if (anomaly.status !== "hidden" || !inRange) {
      return anomaly;
    }
    return { ...anomaly, status: "detected" as const };
  });
}

/**
 * Five consecutive ticks with the light on and the ROV within 2 tiles mark a
 * segment inspected (§6.3). Every segment in range accumulates, which is what
 * makes the far end of the cable reachable at the tether limit.
 */
function inspectCable(
  cable: readonly CableSegmentState[],
  from: Vec2,
  cameraOn: boolean,
): readonly CableSegmentState[] {
  return cable.map((segment) => {
    if (segment.inspected) {
      return segment;
    }
    if (!cameraOn || distanceToSegment(from, segment.index) > INSPECTION_RANGE) {
      return segment.inspectionTicks === 0 ? segment : { ...segment, inspectionTicks: 0 };
    }
    const inspectionTicks = segment.inspectionTicks + 1;
    return {
      ...segment,
      inspectionTicks,
      inspected: inspectionTicks >= INSPECTION_TICKS,
    };
  });
}

/** Total arm ticks needed for an anomaly (`DOMAIN_MODEL.md` §6.4). */
export function repairTicksRequired(severity: number): number {
  return REPAIR_TICKS_PER_SEVERITY * severity;
}

/** Tool wear applied when a repair completes (`DOMAIN_MODEL.md` §6.4). */
export function repairToolWear(severity: number): number {
  return REPAIR_TOOL_WEAR_PER_SEVERITY * severity;
}

function nearestRepairable(state: CableMissionState): AnomalyState | undefined {
  return state.anomalies
    .filter(
      (anomaly) =>
        anomaly.status === "diagnosed" &&
        distance(anomaly.position, state.rov.position) <= REPAIR_RANGE &&
        state.rov.tool >= repairToolWear(anomaly.severity),
    )
    .sort((left, right) => {
      const byDistance =
        distance(left.position, state.rov.position) - distance(right.position, state.rov.position);
      return byDistance === 0 ? left.id.localeCompare(right.id) : byDistance;
    })[0];
}

/** 90° cone around the ROV heading, `|angle| <= 45°` (DOMAIN_MODEL §6.3). */
function isInsideCameraCone(from: Vec2, heading: Vec2, target: Vec2): boolean {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    return true;
  }
  const headingLength = Math.hypot(heading.x, heading.y);
  if (headingLength === 0) {
    return false;
  }
  const cosine = (dx * heading.x + dy * heading.y) / (length * headingLength);
  return cosine >= Math.cos((CAMERA_CONE_DEGREES / 2) * (Math.PI / 180));
}

/**
 * Three consecutive camera ticks inside the cone diagnose a contact. Turning
 * the light off or leaving the cone resets the streak (DOMAIN_MODEL §6.3).
 */
function diagnoseAnomalies(
  anomalies: readonly AnomalyState[],
  rov: RovState,
  cameraOn: boolean,
): readonly AnomalyState[] {
  return anomalies.map((anomaly) => {
    if (anomaly.status !== "detected") {
      return anomaly;
    }
    const visible =
      cameraOn &&
      distance(anomaly.position, rov.position) <= CAMERA_RANGE &&
      isInsideCameraCone(rov.position, rov.heading, anomaly.position);
    if (!visible) {
      return anomaly.diagnosisProgress === 0
        ? anomaly
        : { ...anomaly, diagnosisProgress: 0 };
    }
    const diagnosisProgress = anomaly.diagnosisProgress + 1;
    return diagnosisProgress >= DIAGNOSIS_TICKS
      ? { ...anomaly, status: "diagnosed" as const, diagnosisProgress: DIAGNOSIS_TICKS }
      : { ...anomaly, diagnosisProgress };
  });
}

interface RepairOutcome {
  readonly anomalies: readonly AnomalyState[];
  readonly battery: number;
  readonly tool: number;
  readonly targetId: string | null;
}

/** One repair slot per tick; leaving range resets the progress (C5–C7). */
function advanceRepair(
  state: CableMissionState,
  position: Vec2,
  battery: number,
): RepairOutcome {
  let targetId = state.intents.repairTargetId;
  if (targetId === null) {
    return { anomalies: state.anomalies, battery, tool: state.rov.tool, targetId: null };
  }

  const target = state.anomalies.find((anomaly) => anomaly.id === targetId);
  if (!target || target.status !== "diagnosed") {
    return { anomalies: state.anomalies, battery, tool: state.rov.tool, targetId: null };
  }
  if (distance(target.position, position) > REPAIR_RANGE) {
    return {
      anomalies: state.anomalies.map((anomaly) =>
        anomaly.id === targetId && anomaly.repairProgress !== 0
          ? { ...anomaly, repairProgress: 0 }
          : anomaly,
      ),
      battery,
      tool: state.rov.tool,
      targetId: null,
    };
  }

  const needed = repairTicksRequired(target.severity);
  const repairProgress = target.repairProgress + 1;
  const drained = battery - REPAIR_BATTERY_DRAIN;
  if (repairProgress >= needed) {
    return {
      anomalies: state.anomalies.map((anomaly) =>
        anomaly.id === targetId
          ? { ...anomaly, status: "repaired" as const, repairProgress: needed }
          : anomaly,
      ),
      battery: drained,
      tool: clamp(state.rov.tool - repairToolWear(target.severity), 0, 100),
      targetId: null,
    };
  }
  return {
    anomalies: state.anomalies.map((anomaly) =>
      anomaly.id === targetId ? { ...anomaly, repairProgress } : anomaly,
    ),
    battery: drained,
    tool: state.rov.tool,
    targetId,
  };
}

export function repairedCount(anomalies: readonly AnomalyState[]): number {
  return anomalies.filter((anomaly) => anomaly.status === "repaired").length;
}

export function diagnosedCount(anomalies: readonly AnomalyState[]): number {
  return anomalies.filter(
    (anomaly) => anomaly.status === "diagnosed" || anomaly.status === "repaired",
  ).length;
}

/**
 * Terminal classification (`DOMAIN_MODEL.md` §4.3). A lost ROV always fails;
 * an abort intent survives until recovery; otherwise three of four repairs
 * plus recovery is a success, anything else is partial.
 */
export function classifyMission(state: CableMissionState): MissionStatus {
  if (state.rov.status === "lost") {
    return "failed";
  }
  if (state.mission.status === "aborted") {
    return "aborted";
  }
  if (
    state.rov.status === "recovered" &&
    repairedCount(state.anomalies) / ANOMALY_COUNT >= SUCCESS_REPAIR_RATIO
  ) {
    return "success";
  }
  return "partial";
}

/** Avoids `-0` in snapshots and JSON, e.g. `Math.round((49.5 - 50) / 10)`. */
function noNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function round2(value: number): number {
  return noNegativeZero(Math.round(value * 100) / 100);
}

/** Unrepaired anomalies at settlement — counted only, never added to contacts. */
export function missedAnomalyCount(state: CableMissionState): number {
  return ANOMALY_COUNT - repairedCount(state.anomalies);
}

/** `penalty = 10 × missed + 0.5 × hullDamage + (aborted ? 15 : 0)` (§9). */
export function missionPenalty(state: CableMissionState): number {
  return round2(
    PENALTY_PER_MISSED_ANOMALY * missedAnomalyCount(state) +
      PENALTY_PER_HULL_DAMAGE * state.hullDamage +
      (state.mission.status === "aborted" ? ABORT_PENALTY : 0),
  );
}

/** Pure economic settlement for a terminal state (DOMAIN_MODEL §9, ADR 011). */
export function missionSettlement(state: CableMissionState): MissionResultSnapshot {
  const base = weightedBase(state);
  const penalty = missionPenalty(state);
  const score = round2(clamp(base - penalty, 0, 100));
  const failed = state.mission.status === "failed";
  const payout = failed ? 0 : Math.round((state.mission.reward * score) / 100);
  const net = payout - state.mission.cost;
  const reputationDelta = failed
    ? MIN_REPUTATION_DELTA
    : noNegativeZero(
        clamp(
          Math.round((score - REPUTATION_NEUTRAL_SCORE) / REPUTATION_DIVISOR),
          MIN_REPUTATION_DELTA,
          MAX_REPUTATION_DELTA,
        ),
      );

  return {
    base,
    penalty,
    score,
    payout,
    net,
    reputationDelta,
    missedAnomalies: missedAnomalyCount(state),
    hullDamage: state.hullDamage,
    aborted: state.mission.status === "aborted",
  };
}

/**
 * Freezes the outcome and the economic settlement once, on the terminal tick.
 * Repeated calls with a settled state are idempotent (ADR 011).
 */
export function withOutcome(state: CableMissionState): CableMissionState {
  const terminal =
    state.rov.status === "recovered" ||
    state.rov.status === "lost" ||
    state.mission.clock >= state.mission.deadline;
  if (!terminal || state.result !== null) {
    return state;
  }
  const status = classifyMission(state);
  const classified: CableMissionState =
    status === state.mission.status
      ? state
      : { ...state, mission: { ...state.mission, status } };
  const result = missionSettlement(classified);

  return {
    ...classified,
    company: {
      budget: Math.max(0, classified.company.budget + result.payout),
      reputation: clamp(classified.company.reputation + result.reputationDelta, 0, 100),
    },
    result,
  };
}

function isResting(status: RovStatus): boolean {
  return status === DOCKED || status === "recovered" || status === "lost";
}

/**
 * One 100 ms tick — `DOMAIN_MODEL` §5, steps 1-8.
 *
 * The step reads no randomness: M-01 draws its world once at generation, so the
 * tick context is not needed (DOMAIN_MODEL §10).
 */
export function stepCableMission(state: CableMissionState): CableMissionState {
  if (
    isResting(state.rov.status) ||
    state.result !== null ||
    state.mission.clock >= state.mission.deadline
  ) {
    return state;
  }

  const move = advanceRov(state);
  let battery = state.rov.battery;
  // Sonar cooldown ticks down every tick, including the ping tick (DOMAIN_MODEL §6.2).
  let cooldown = Math.max(0, state.rov.sonarCooldown - 1);
  let anomalies = state.anomalies;
  let cable = state.cable;
  let tool = state.rov.tool;
  let repairTargetId = state.intents.repairTargetId;

  // 3. Sonar: the dispatch already validated cooldown and battery.
  let pinged = false;
  if (state.intents.ping && cooldown === 0 && battery >= SONAR_COST) {
    anomalies = revealContacts(anomalies, move.rov.position);
    battery -= SONAR_COST;
    cooldown = SONAR_COOLDOWN_TICKS;
    pinged = true;
  }

  // 4. Camera: light drain, cable inspection and anomaly diagnosis.
  if (state.rov.cameraOn) {
    battery -= LIGHT_DRAIN;
  }
  cable = inspectCable(cable, move.rov.position, state.rov.cameraOn);
  anomalies = diagnoseAnomalies(anomalies, move.rov, state.rov.cameraOn);

  // 5. Arm: one repair slot, range and tool checks (C4–C7).
  const repair = advanceRepair({ ...state, anomalies }, move.rov.position, battery);
  anomalies = repair.anomalies;
  battery = repair.battery;
  tool = repair.tool;
  repairTargetId = repair.targetId;

  // 6. Battery: idle + movement, clamped to [0, 100] (constraint C1).
  battery -= IDLE_DRAIN;
  if (move.moved) {
    battery -= movementDrain(state.rov.speedMode);
  }
  battery = clamp(battery, 0, 100);
  const hull = clamp(move.rov.hull - move.hullDamage, 0, 100);
  // Accumulate only hull points actually lost, so hullDamage stays in [0, 100].
  const hullDamage = clamp(state.hullDamage + (move.rov.hull - hull), 0, 100);

  // 7. Mission clock.
  const clock = state.mission.clock + 1;

  // 8. Terminal conditions: recovery, battery/hull loss, or the deadline (C8).
  const atVessel = distance(move.rov.position, VESSEL) <= RECOVER_RADIUS;
  let status = move.rov.status;
  if (status === "deployed" && (move.moved || pinged || state.rov.cameraOn)) {
    status = "active";
  }
  if (status === "returning" && atVessel) {
    status = "recovered";
  }
  if (battery <= 0 || hull <= 0) {
    status = atVessel ? "recovered" : "lost";
  }

  return withOutcome({
    ...state,
    rov: { ...move.rov, battery, hull, tool, status, sonarCooldown: cooldown },
    intents: { move: state.intents.move, ping: false, repairTargetId },
    anomalies,
    cable,
    hullDamage,
    mission: { ...state.mission, clock },
  });
}

export function isCableMissionFinished(state: CableMissionState): boolean {
  const status = state.rov.status;
  return status === "recovered" || status === "lost" || state.mission.clock >= state.mission.deadline;
}

export function cableMetrics(state: CableMissionState): MissionMetrics {
  const inspectedSegments = state.cable.filter((segment) => segment.inspected).length;
  const detectedAnomalies = state.anomalies.filter((anomaly) => anomaly.status !== "hidden").length;

  return {
    battery: round2(state.rov.battery),
    hull: round2(state.rov.hull),
    tool: round2(state.rov.tool),
    tether: TETHER_RADIUS,
    clock: state.mission.clock,
    inspectedSegments,
    totalSegments: CABLE_SEGMENTS,
    detectedAnomalies,
    diagnosedAnomalies: diagnosedCount(state.anomalies),
    repairedAnomalies: repairedCount(state.anomalies),
    totalAnomalies: ANOMALY_COUNT,
    budget: round2(state.company.budget),
    reputation: round2(state.company.reputation),
  };
}

/** Fresh, framework-agnostic projection — mutating it never touches engine state. */
function toMissionPayload(state: CableMissionState): MissionSnapshot {
  const { rov } = state;

  return {
    tileSize: TILE_SIZE,
    columns: MAP_COLUMNS,
    rows: MAP_ROWS,
    vessel: { ...VESSEL },
    cable: {
      y: CABLE_Y,
      segments: state.cable.map((segment) => ({
        index: segment.index,
        startX: segmentStartX(segment.index),
        endX: segmentEndX(segment.index),
        inspected: segment.inspected,
      })),
    },
    currents: state.currents.map((zone) => ({
      x: zone.x,
      y: zone.y,
      width: zone.width,
      height: zone.height,
      drift: { ...zone.drift },
    })),
    structures: state.structures.map((rect) => ({ ...rect })),
    rov: {
      x: rov.position.x,
      y: rov.position.y,
      heading: { ...rov.heading },
      speedMode: rov.speedMode,
      status: rov.status,
      cameraOn: rov.cameraOn,
      sonarCooldown: rov.sonarCooldown,
      depthRating: rov.depthRating,
    },
    // Anti-leak: hidden anomalies never leave the domain, and a detected
    // contact stays position-only until the camera has diagnosed it (§6).
    contacts: state.anomalies.flatMap((anomaly): readonly ContactSnapshot[] => {
      const base = {
        id: anomaly.id,
        x: anomaly.position.x,
        y: anomaly.position.y,
      };
      switch (anomaly.status) {
        case "hidden":
          return [];
        case "detected":
          return [{ ...base, status: "detected" }];
        case "diagnosed":
          return [
            {
              ...base,
              status: "diagnosed",
              type: anomaly.type,
              severity: anomaly.severity,
              repairProgress: anomaly.repairProgress,
              repairTicksRequired: repairTicksRequired(anomaly.severity),
            },
          ];
        case "repaired":
          return [
            { ...base, status: "repaired", type: anomaly.type, severity: anomaly.severity },
          ];
      }
    }),
    clock: state.mission.clock,
    deadline: state.mission.deadline,
    status: state.mission.status,
    ...(state.result ? { result: { ...state.result } } : {}),
  };
}

/** Weighted base before the M5 penalty (`DOMAIN_MODEL` §9). */
function weightedBreakdown(state: CableMissionState): ScoreBreakdown {
  const inspected = state.cable.filter((segment) => segment.inspected).length;
  const detected = state.anomalies.filter((anomaly) => anomaly.status !== "hidden").length;
  const batteryUsed = 100 - state.rov.battery;
  const ticksUsed = state.mission.clock;
  const efficiency =
    clamp(1 - 0.5 * (batteryUsed / 100) - 0.5 * (ticksUsed / state.mission.deadline)) * 100;

  return weightedScore([
    { key: "coverage", value: (inspected / CABLE_SEGMENTS) * 100, weight: 0.3 },
    { key: "detection", value: (detected / ANOMALY_COUNT) * 100, weight: 0.25 },
    { key: "diagnosis", value: (diagnosedCount(state.anomalies) / ANOMALY_COUNT) * 100, weight: 0.2 },
    { key: "repair", value: (repairedCount(state.anomalies) / ANOMALY_COUNT) * 100, weight: 0.15 },
    { key: "efficiency", value: efficiency, weight: 0.1 },
  ]);
}

export function weightedBase(state: CableMissionState): number {
  return weightedBreakdown(state).total;
}

/**
 * Final score with the documented penalty (`DOMAIN_MODEL` §9, ADR 011):
 * `clamp(base - penalty, 0, 100)` rounded to 2 decimals. Payout and reputation
 * are applied once in `missionSettlement` on the terminal tick.
 */
export function scoreCableMission(state: CableMissionState): ScoreBreakdown {
  const breakdown = weightedBreakdown(state);
  const penalty = missionPenalty(state);

  return {
    ...breakdown,
    base: breakdown.total,
    penalty,
    total: round2(clamp(breakdown.total - penalty, 0, 100)),
  };
}

/**
 * M-01 as a `DomainRules` implementation. The seed is used once, at generation;
 * the engine's own RNG is only validated, because M-01 has no per-tick draw.
 */
export function createCableMission(seed: number): DomainRules<CableMissionState, MissionMetrics> {
  const initial = createCableMissionState(seed);

  return {
    id: CABLE_MISSION_ID,
    maxTicks: CABLE_MISSION_MAX_TICKS,
    createInitialState: () => initial,
    applyAction: applyCableAction,
    step: (state: CableMissionState, context: TickContext) => {
      void context;
      return stepCableMission(state);
    },
    isFinished: isCableMissionFinished,
    toSnapshot: toCableSnapshot,
    score: scoreCableMission,
  };
}
/** Full snapshot: HUD metrics plus the typed mission payload (ARCHITECTURE.md §4). */
export function toCableSnapshot(state: CableMissionState): SimulationSnapshot<MissionMetrics> {
  return {
    tick: 0,
    maxTicks: CABLE_MISSION_MAX_TICKS,
    phase: "running",
    metrics: cableMetrics(state),
    mission: toMissionPayload(state),
  };
}