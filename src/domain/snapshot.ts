/**
 * UI-safe projections of the mission world — `docs/ARCHITECTURE.md` §4 and §6.
 *
 * These types live on their own so the generic `SimulationSnapshot` contract can
 * reference them without depending on a scenario. Nothing here contains a rule:
 * a snapshot is a read-only view the renderer and the HUD are allowed to draw.
 *
 * Anti-leak rule (`ARCHITECTURE.md` §6): hidden anomalies are never part of a
 * snapshot. A contact only exists once sonar has revealed it, and its type and
 * severity stay hidden until the camera has diagnosed it (M4).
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

/** Terminal outcomes are assigned when the ROV is recovered, lost or the clock expires (M4). */
export type MissionStatus =
  | "planned"
  | "active"
  | "aborted"
  | "success"
  | "partial"
  | "failed";

export type AnomalyType = "corrosion" | "crack" | "abrasion";

/** A contact is revealed by sonar, then identified by the camera, then repaired. */
export type ContactStatus = "detected" | "diagnosed" | "repaired";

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
  readonly diagnosedAnomalies: number;
  readonly repairedAnomalies: number;
  readonly totalAnomalies: number;
  readonly budget: number;
  readonly reputation: number;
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

interface ContactBase {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

/**
 * A sonar contact carries position only until the camera has identified it
 * (`PRD.md` §8.3, anti-leak rule in `ARCHITECTURE.md` §6). Type, severity and
 * repair progress are present only once diagnosis happened.
 */
export type ContactSnapshot =
  | (ContactBase & { readonly status: "detected" })
  | (ContactBase & {
      readonly status: "diagnosed";
      readonly type: AnomalyType;
      readonly severity: number;
      readonly repairProgress: number;
      readonly repairTicksRequired: number;
    })
  | (ContactBase & {
      readonly status: "repaired";
      readonly type: AnomalyType;
      readonly severity: number;
    });

/**
 * Frozen economic settlement published once the run reaches a terminal state
 * (DOMAIN_MODEL §9). `missedAnomalies` is a count only: no hidden contact is
 * ever revealed through the result.
 */
export interface MissionResultSnapshot {
  readonly base: number;
  readonly penalty: number;
  readonly score: number;
  readonly payout: number;
  readonly net: number;
  readonly reputationDelta: number;
  readonly missedAnomalies: number;
  readonly hullDamage: number;
  readonly aborted: boolean;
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
  readonly result?: MissionResultSnapshot;
}