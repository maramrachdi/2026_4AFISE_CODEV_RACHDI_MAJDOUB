import { describe, expect, it } from "vitest";
import {
  applyCableAction,
  createCableMissionState,
  DomainError,
  stepCableMission,
  VESSEL,
  type CableMissionState,
  type RovState,
  type Vec2,
} from "@/domain";

/** Deployed ROV in still water, so every assertion only measures the rule under test. */
function deployed(overrides: Partial<RovState> = {}): CableMissionState {
  const still: CableMissionState = { ...createCableMissionState(1), currents: [] };
  const state = applyCableAction(still, { type: "deploy" });
  return { ...state, rov: { ...state.rov, ...overrides } };
}

function move(state: CableMissionState, x: number, y: number): CableMissionState {
  return applyCableAction(state, { type: "move", payload: { x, y } });
}

function positionAfter(state: CableMissionState, x: number, y: number): Vec2 {
  return stepCableMission(move(state, x, y)).rov.position;
}

describe("movement", () => {
  it("moves one speed step per tick (normal = 2 tiles/s = 0.2 tiles/tick)", () => {
    const next = positionAfter(deployed(), 1, 0);

    expect(next.x).toBeCloseTo(VESSEL.x + 0.2, 10);
    expect(next.y).toBeCloseTo(VESSEL.y, 10);
  });

  it("honours the speed mode (eco 0.1, boost 0.35 tiles/tick)", () => {
    const eco = positionAfter(applyCableAction(deployed(), { type: "setSpeed", payload: { speed: 0 } }), 1, 0);
    const boost = positionAfter(
      applyCableAction(deployed(), { type: "setSpeed", payload: { speed: 2 } }),
      1,
      0,
    );

    expect(eco.x).toBeCloseTo(VESSEL.x + 0.1, 10);
    expect(boost.x).toBeCloseTo(VESSEL.x + 0.35, 10);
  });

  it("normalizes diagonals so they are not faster than cardinal moves", () => {
    const next = positionAfter(deployed({ position: { x: 10, y: 12 } }), 1, 1);
    const dx = next.x - 10;
    const dy = next.y - 12;

    expect(dx).toBeCloseTo(dy, 10);
    expect(Math.hypot(dx, dy)).toBeCloseTo(0.2, 10);
  });

  it("stays put when no direction is held and there is no current", () => {
    const next = stepCableMission(deployed({ position: { x: 10, y: 12 } }));

    expect(next.rov.position).toEqual({ x: 10, y: 12 });
  });

  it("adds the current drift to the player movement", () => {
    const drift = {
      x: 0,
      y: 0,
      width: 40,
      height: 24,
      drift: { x: 0.1, y: -0.1 },
    };
    const state: CableMissionState = { ...deployed({ position: { x: 10, y: 12 } }), currents: [drift] };
    const next = positionAfter(state, 1, 0);

    expect(next.x).toBeCloseTo(10.3, 10);
    expect(next.y).toBeCloseTo(11.9, 10);
  });

  it("turns the heading to the input direction", () => {
    const east = stepCableMission(move(deployed(), 1, 0));
    const south = stepCableMission(move(deployed(), 0, 1));

    expect(east.rov.heading).toEqual({ x: 1, y: 0 });
    expect(south.rov.heading).toEqual({ x: 0, y: 1 });
  });

  it("rejects a move while the ROV is docked", () => {
    expect(() => move(createCableMissionState(1), 1, 0)).toThrow(DomainError);
  });

  it("rejects a malformed move payload", () => {
    const state = deployed();

    expect(() => applyCableAction(state, { type: "move", payload: { x: 2, y: 0 } })).toThrow(
      DomainError,
    );
    expect(() => applyCableAction(state, { type: "move", payload: { x: 0.5, y: 0 } })).toThrow(
      DomainError,
    );
    expect(() => applyCableAction(state, { type: "move" })).toThrow(DomainError);
  });
});

describe("constraint C2 — tether radius", () => {
  it("rejects an axis that would leave the 30-tile radius", () => {
    // 29.9 tiles from the vessel: +0.2 east would be 30.1.
    const state = deployed({ position: { x: VESSEL.x + 29.9, y: VESSEL.y } });
    const next = positionAfter(state, 1, 0);

    expect(next.x).toBeCloseTo(VESSEL.x + 29.9, 10);
    expect(next.y).toBeCloseTo(VESSEL.y, 10);
  });

  it("still allows the other axis, so a blocked axis does not freeze the ROV", () => {
    const state = deployed({ position: { x: VESSEL.x + 29.9, y: VESSEL.y } });
    const next = positionAfter(state, 0, 1);

    expect(next.y).toBeCloseTo(VESSEL.y + 0.2, 10);
    expect(next.x).toBeCloseTo(VESSEL.x + 29.9, 10);
  });
});

describe("constraint C3 — depth rating", () => {
  it("refuses to enter the trench (row 3 is 230 m > 220 m rating)", () => {
    const state = deployed({ position: { x: 10, y: 4 } });
    const next = positionAfter(state, 0, -1);

    expect(next.y).toBeCloseTo(4, 10);
  });

  it("allows row 4, which is exactly at the rating", () => {
    const state = deployed({ position: { x: 10, y: 4.5 } });
    const next = positionAfter(state, 0, -1);

    expect(next.y).toBeCloseTo(4.3, 10);
  });
});

describe("map bounds", () => {
  it("cannot leave the west edge", () => {
    const state = deployed({ position: { x: 0.1, y: 12 } });
    const next = positionAfter(state, -1, 0);

    expect(next.x).toBeCloseTo(0.1, 10);
  });
});

describe("collision", () => {
  it("costs 10 hull and stops the move into a structure", () => {
    // Tile (9, 5) is a structure; 8.9 + 0.2 would cross into it.
    const state = deployed({ position: { x: 8.9, y: 5.5 } });
    const next = stepCableMission(move(state, 1, 0));

    expect(next.rov.position.x).toBeCloseTo(8.9, 10);
    expect(next.rov.hull).toBe(90);
  });
});