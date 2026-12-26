import { describe, expect, it } from "vitest";
import { createRandomSource, DomainError } from "@/domain";
import {
  CABLE_END_X,
  CABLE_SEGMENTS,
  CABLE_SEGMENT_WIDTH,
  CABLE_START_X,
  CABLE_Y,
  MAP_COLUMNS,
  MAP_ROWS,
  ROV_DEPTH_RATING,
  STRUCTURES,
  SURFACE_DEPTH,
  TRENCH_DEPTH,
  VESSEL,
  createCurrentZones,
  currentAt,
  depthAt,
  distance,
  distanceToSegment,
  isInsideMap,
  isStructure,
  nearestSegment,
  segmentCenter,
  segmentEndX,
  segmentStartX,
} from "@/domain";

describe("world geometry", () => {
  it("declares the documented map and cable", () => {
    expect(MAP_COLUMNS).toBe(40);
    expect(MAP_ROWS).toBe(24);
    expect(VESSEL).toEqual({ x: 2, y: 12 });
    expect(CABLE_Y).toBe(12);
    expect(CABLE_START_X).toBe(4);
    expect(CABLE_END_X).toBe(36);
    expect(CABLE_SEGMENTS).toBe(12);
    expect(CABLE_SEGMENT_WIDTH).toBeCloseTo(32 / 12, 10);
  });

  it("bounds the map half-open so a tile is never shared by two rows", () => {
    expect(isInsideMap({ x: 0, y: 0 })).toBe(true);
    expect(isInsideMap({ x: MAP_COLUMNS - 0.01, y: MAP_ROWS - 0.01 })).toBe(true);
    expect(isInsideMap({ x: -0.1, y: 5 })).toBe(false);
    expect(isInsideMap({ x: MAP_COLUMNS, y: 5 })).toBe(false);
    expect(isInsideMap({ x: 5, y: -0.1 })).toBe(false);
    expect(isInsideMap({ x: 5, y: MAP_ROWS })).toBe(false);
  });

  it("maps the north trench to 260 m and the shelf to 20 m", () => {
    expect(depthAt(0)).toBe(TRENCH_DEPTH);
    expect(depthAt(MAP_ROWS)).toBe(SURFACE_DEPTH);
    expect(depthAt(12)).toBe(140);
    expect(depthAt(4)).toBe(ROV_DEPTH_RATING);
    expect(depthAt(3)).toBeGreaterThan(depthAt(4));
  });

  it("rejects a row outside the map instead of guessing a depth", () => {
    expect(() => depthAt(-1)).toThrow(DomainError);
    expect(() => depthAt(MAP_ROWS + 1)).toThrow(DomainError);
    expect(() => depthAt(Number.NaN)).toThrow(DomainError);
  });

  it("chains the twelve segments across the cable without gap", () => {
    expect(segmentStartX(0)).toBe(CABLE_START_X);
    expect(segmentEndX(CABLE_SEGMENTS - 1)).toBeCloseTo(CABLE_END_X, 10);

    for (let index = 1; index < CABLE_SEGMENTS; index += 1) {
      expect(segmentStartX(index)).toBeCloseTo(segmentEndX(index - 1), 10);
      expect(segmentCenter(index).y).toBe(CABLE_Y);
    }
  });

  it("rejects a segment index outside the cable", () => {
    expect(() => segmentStartX(CABLE_SEGMENTS)).toThrow(DomainError);
    expect(() => segmentEndX(-1)).toThrow(DomainError);
    expect(() => segmentStartX(1.5)).toThrow(DomainError);
  });

  it("measures distance to the segment span, not to its middle", () => {
    const centre = segmentCenter(3);

    expect(distanceToSegment(centre, 3)).toBeCloseTo(0, 10);
    expect(distanceToSegment({ x: centre.x, y: CABLE_Y + 3 }, 3)).toBeCloseTo(3, 10);
    expect(distanceToSegment({ x: 0, y: CABLE_Y }, 0)).toBeCloseTo(CABLE_START_X, 10);
  });

  it("finds the nearest segment inside the radius and nothing beyond it", () => {
    const centre = segmentCenter(5);

    expect(nearestSegment(centre, 2)).toBe(5);
    expect(nearestSegment({ x: centre.x, y: CABLE_Y + 1.99 }, 2)).toBe(5);
    expect(nearestSegment({ x: centre.x, y: CABLE_Y + 2.01 }, 2)).toBeNull();
    expect(nearestSegment({ x: 20, y: 0 }, 1)).toBeNull();
  });

  it("resolves a boundary tie to the lowest segment index", () => {
    const boundary = { x: segmentEndX(0), y: CABLE_Y };

    expect(distanceToSegment(boundary, 0)).toBeCloseTo(distanceToSegment(boundary, 1), 10);
    expect(nearestSegment(boundary, 2)).toBe(0);
  });

  it("keeps the cable row free of structures", () => {
    expect(STRUCTURES.length).toBeGreaterThan(0);
    for (const rect of STRUCTURES) {
      const coversCableRow = rect.y <= CABLE_Y && rect.y + rect.height > CABLE_Y;
      expect(coversCableRow).toBe(false);
    }
    expect(isStructure({ x: 9.5, y: 5.5 })).toBe(true);
    expect(isStructure({ x: 9.5, y: 12 })).toBe(false);
  });
});

describe("current zones", () => {
  it("draws three zones inside the map with a documented drift", () => {
    const zones = createCurrentZones(createRandomSource(7));

    expect(zones).toHaveLength(3);
    for (const zone of zones) {
      expect(zone.x).toBeGreaterThanOrEqual(0);
      expect(zone.y).toBeGreaterThanOrEqual(0);
      expect(zone.x + zone.width).toBeLessThanOrEqual(MAP_COLUMNS);
      expect(zone.y + zone.height).toBeLessThanOrEqual(MAP_ROWS);
      expect(Math.abs(zone.drift.x)).toBeGreaterThanOrEqual(0.05);
      expect(Math.abs(zone.drift.x)).toBeLessThanOrEqual(0.15);
      expect(Math.abs(zone.drift.y)).toBeGreaterThanOrEqual(0.05);
      expect(Math.abs(zone.drift.y)).toBeLessThanOrEqual(0.15);
    }
  });

  it("replays the same zones for the same seed", () => {
    expect(createCurrentZones(createRandomSource(2026))).toEqual(
      createCurrentZones(createRandomSource(2026)),
    );
  });

  it("returns the first matching zone and no drift outside", () => {
    const zones = [
      { x: 0, y: 0, width: 5, height: 5, drift: { x: 0.1, y: 0 } },
      { x: 0, y: 0, width: 9, height: 9, drift: { x: 0, y: -0.2 } },
    ];

    expect(currentAt({ x: 1, y: 1 }, zones)).toEqual({ x: 0.1, y: 0 });
    expect(currentAt({ x: 7, y: 7 }, zones)).toEqual({ x: 0, y: -0.2 });
    expect(currentAt({ x: 30, y: 20 }, zones)).toEqual({ x: 0, y: 0 });
  });
});

describe("distance", () => {
  it("is euclidean", () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});