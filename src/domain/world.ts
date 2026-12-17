import { DomainError } from "./errors";
import type { Vec2 } from "./snapshot";
import type { RandomSource } from "./types";

/**
 * Static world geometry for the M-01 cable mission — `docs/DOMAIN_MODEL.md` §2.
 *
 * Everything here is a pure function of its arguments: no clock, no state, no
 * randomness except the injected `RandomSource` used once at mission generation.
 */

/** One tile is one metre (DOMAIN_MODEL §2). */
export const TILE_SIZE = 1;
export const MAP_COLUMNS = 40;
export const MAP_ROWS = 24;

/** Deeper than this and the ROV cannot go (constraint C3). */
export const ROV_DEPTH_RATING = 220;
/** Hard radius around the vessel (constraint C2). */
export const TETHER_RADIUS = 30;

/** Surface support vessel: ROV home, deployment and recovery point. */
export const VESSEL: Vec2 = { x: 2, y: 12 };

/** The subsea cable runs west to east across row 12 in twelve segments. */
export const CABLE_Y = 12;
export const CABLE_START_X = 4;
export const CABLE_END_X = 36;
export const CABLE_SEGMENTS = 12;
export const CABLE_SEGMENT_WIDTH = (CABLE_END_X - CABLE_START_X) / CABLE_SEGMENTS;

/** Depth gradient: row 0 is the north trench, row 24 the surface shelf. */
export const TRENCH_DEPTH = 260;
export const SURFACE_DEPTH = 20;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A water column rectangle with a constant drift (DOMAIN_MODEL §3, Environment). */
export interface CurrentZone extends Rect {
  readonly drift: Vec2;
}

/**
 * Static obstacles. Entering one costs 10 hull and stops the move (DOMAIN_MODEL
 * §6.1). They deliberately avoid row 12 so the cable stays inspectable.
 */
export const STRUCTURES: readonly Rect[] = [
  { x: 9, y: 5, width: 3, height: 2 },
  { x: 22, y: 17, width: 4, height: 2 },
  { x: 30, y: 6, width: 2, height: 3 },
];

/** Euclidean distance in tiles. */
export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Half-open map bounds: `x` in `[0, columns)`, `y` in `[0, rows)`. */
export function isInsideMap(point: Vec2): boolean {
  return point.x >= 0 && point.x < MAP_COLUMNS && point.y >= 0 && point.y < MAP_ROWS;
}

/**
 * Water depth in metres for a row: 260 m at the trench (row 0) down to 20 m at
 * the surface shelf (row 24). Linear, so the 220 m rating leaves rows 0-3
 * impassable and row 4 exactly at the limit.
 */
export function depthAt(y: number): number {
  if (!Number.isFinite(y) || y < 0 || y > MAP_ROWS) {
    throw new DomainError(`row must be within [0, ${MAP_ROWS}], received ${y}`);
  }
  return TRENCH_DEPTH - ((TRENCH_DEPTH - SURFACE_DEPTH) / MAP_ROWS) * y;
}

/** True when the tile under `point` is a structure. */
export function isStructure(point: Vec2): boolean {
  const tileX = Math.floor(point.x);
  const tileY = Math.floor(point.y);
  return STRUCTURES.some(
    (rect) =>
      tileX >= rect.x &&
      tileX < rect.x + rect.width &&
      tileY >= rect.y &&
      tileY < rect.y + rect.height,
  );
}

function assertSegmentIndex(index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= CABLE_SEGMENTS) {
    throw new DomainError(`segment index must be within [0, ${CABLE_SEGMENTS - 1}], received ${index}`);
  }
}

/** Left edge of a cable segment, in tiles. */
export function segmentStartX(index: number): number {
  assertSegmentIndex(index);
  return CABLE_START_X + index * CABLE_SEGMENT_WIDTH;
}

/** Right edge (exclusive) of a cable segment, in tiles. */
export function segmentEndX(index: number): number {
  assertSegmentIndex(index);
  return segmentStartX(index) + CABLE_SEGMENT_WIDTH;
}

/** Middle of a cable segment: where its anomaly would sit. */
export function segmentCenter(index: number): Vec2 {
  return { x: segmentStartX(index) + CABLE_SEGMENT_WIDTH / 2, y: CABLE_Y };
}

/** Shortest distance from `point` to the segment's span on row `CABLE_Y`. */
export function distanceToSegment(point: Vec2, index: number): number {
  const start = segmentStartX(index);
  const end = segmentEndX(index);
  const clampedX = Math.min(Math.max(point.x, start), end);
  return Math.hypot(point.x - clampedX, point.y - CABLE_Y);
}

/**
 * Closest segment to `point` within `maxDistance`, or `null`.
 * Ties resolve to the lowest index so inspection is deterministic.
 */
export function nearestSegment(point: Vec2, maxDistance = Number.POSITIVE_INFINITY): number | null {
  let best: number | null = null;
  let bestDistance = maxDistance;

  for (let index = 0; index < CABLE_SEGMENTS; index += 1) {
    const candidate = distanceToSegment(point, index);
    const isCloser = best === null ? candidate <= bestDistance : candidate < bestDistance;
    if (isCloser) {
      best = index;
      bestDistance = candidate;
    }
  }

  return best;
}

function drawInteger(random: RandomSource, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

/** One drift component: 0.05-0.15 tiles/tick, signed (DOMAIN_MODEL §3). */
function drawDriftComponent(random: RandomSource): number {
  const magnitude = 0.05 + random() * 0.1;
  const sign = random() < 0.5 ? -1 : 1;
  return Math.round(sign * magnitude * 1000) / 1000;
}

/**
 * Three seeded current zones. This is the **last** draw of mission generation
 * (`DOMAIN_MODEL` §10): M4 inserts anomaly draws before it and must not move it.
 */
export function createCurrentZones(random: RandomSource): readonly CurrentZone[] {
  const zones: CurrentZone[] = [];

  for (let index = 0; index < 3; index += 1) {
    const width = drawInteger(random, 4, 8);
    const height = drawInteger(random, 3, 6);
    zones.push({
      x: drawInteger(random, 0, MAP_COLUMNS - width),
      y: drawInteger(random, 0, MAP_ROWS - height),
      width,
      height,
      drift: { x: drawDriftComponent(random), y: drawDriftComponent(random) },
    });
  }

  return zones;
}

/** Drift at `point`: the first matching zone, or no drift (DOMAIN_MODEL §6.1). */
export function currentAt(point: Vec2, zones: readonly CurrentZone[]): Vec2 {
  const zone = zones.find(
    (candidate) =>
      point.x >= candidate.x &&
      point.x < candidate.x + candidate.width &&
      point.y >= candidate.y &&
      point.y < candidate.y + candidate.height,
  );

  return zone ? zone.drift : { x: 0, y: 0 };
}