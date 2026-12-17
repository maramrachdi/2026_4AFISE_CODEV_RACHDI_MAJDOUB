/**
 * UI-safe projections of the mission world — `docs/ARCHITECTURE.md` §4 and §6.
 *
 * These types live on their own so the generic `SimulationSnapshot` contract can
 * reference them without depending on a scenario. Nothing here contains a rule:
 * a snapshot is a read-only view the renderer and the HUD are allowed to draw.
 *
 * Anti-leak rule (`ARCHITECTURE.md` §6): hidden anomalies are never part of a
 * snapshot. A contact only exists once sonar has revealed it.
 */

/** Tile-space position; the map origin is top-left, `x` east and `y` south. */
export interface Vec2 {
  readonly x: number;
  readonly y: number;
}

export type SpeedMode = "eco" | "normal" | "boost";

export type RovStatus =
  | "docked"
  | "deployed"
  | "active"
  | "returning"
  | "recovered"
  | "lost";

/** M3 only knows `aborted`; success/partial/failed classification is M4. */
export type MissionStatus = "planned" | "active" | "aborted";

export type AnomalyType = "corrosion" | "crack" | "abrasion";

/** Sonar detection is the only contact state exposed in M3 (diagnosis is M4). */
export type ContactStatus = "detected";

/**
 * Flat numbers for the React HUD (`docs/PRD.md` §7).
 *
 * Declared as a type alias, not an interface, so it stays assignable to the
 * engine's `Record<string, number>` projection.
 */
export type MissionMetrics = {
  readonly battery: number;
  readonly hull: number;
  readonly tool: number;
  readonly tether: number;
  readonly clock: number;
  readonly inspectedSegments: number;
  readonly totalSegments: number;
  readonly detectedAnomalies: number;
  readonly totalAnomalies: number;
};

export interface RovSnapshot {
  readonly x: number;
  readonly y: number;
  /** Unit vector used by the camera cone; `(1, 0)` is east. */
  readonly heading: Vec2;
  readonly speedMode: SpeedMode;
  readonly status: RovStatus;
  readonly cameraOn: boolean;
  readonly sonarCooldown: number;
  readonly depthRating: number;
}

export interface CableSegmentSnapshot {
  readonly index: number;
  readonly startX: number;
  /** Exclusive upper bound on the cable axis. */
  readonly endX: number;
  readonly inspected: boolean;
}

export interface CableSnapshot {
  readonly y: number;
  readonly segments: readonly CableSegmentSnapshot[];
}

export interface CurrentZoneSnapshot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Tiles per tick added to the ROV position before player movement. */
  readonly drift: Vec2;
}

export interface StructureSnapshot {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A sonar contact: position only, never type or severity (`PRD.md` §8.3). */
export interface ContactSnapshot {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly status: ContactStatus;
}

export interface MissionSnapshot {
  readonly tileSize: number;
  readonly columns: number;
  readonly rows: number;
  readonly vessel: Vec2;
  readonly cable: CableSnapshot;
  readonly currents: readonly CurrentZoneSnapshot[];
  readonly structures: readonly StructureSnapshot[];
  readonly rov: RovSnapshot;
  readonly contacts: readonly ContactSnapshot[];
  readonly clock: number;
  readonly deadline: number;
  readonly status: MissionStatus;
}