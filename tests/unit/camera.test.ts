import { describe, expect, it } from "vitest";
import {
  applyCableAction,
  CABLE_Y,
  cableMetrics,
  createCableMissionState,
  INSPECTION_TICKS,
  segmentCenter,
  segmentEndX,
  stepCableMission,
  toCableSnapshot,
  type CableMissionState,
  type RovState,
} from "@/domain";

const TARGET = 3;

function positioned(overrides: Partial<RovState> = {}): CableMissionState {
  const still: CableMissionState = { ...createCableMissionState(1), currents: [] };
  const state = applyCableAction(still, { type: "deploy" });
  return {
    ...state,
    rov: { ...state.rov, ...overrides, position: overrides.position ?? { ...segmentCenter(TARGET) } },
  };
}

function tick(state: CableMissionState, times: number): CableMissionState {
  let next = state;
  for (let index = 0; index < times; index += 1) {
    next = stepCableMission(next);
  }
  return next;
}

function withCamera(state: CableMissionState): CableMissionState {
  return applyCableAction(state, { type: "toggleCamera" });
}

function isInspected(state: CableMissionState, index: number): boolean {
  return state.cable.find((segment) => segment.index === index)?.inspected ?? false;
}

describe("camera inspection", () => {
  it("marks a segment inspected after five consecutive ticks in range", () => {
    const state = withCamera(positioned());

    expect(isInspected(tick(state, INSPECTION_TICKS - 1), TARGET)).toBe(false);
    expect(isInspected(tick(state, INSPECTION_TICKS), TARGET)).toBe(true);
  });

  it("requires the camera to be on", () => {
    const state = positioned();

    expect(isInspected(tick(state, INSPECTION_TICKS * 2), TARGET)).toBe(false);
  });

  it("requires the ROV within 2 tiles of the segment", () => {
    const far = segmentCenter(TARGET);
    const state = withCamera(positioned({ position: { x: far.x, y: far.y + 2.1 } }));

    expect(isInspected(tick(state, INSPECTION_TICKS + 1), TARGET)).toBe(false);
  });

  it("resets the streak when the ROV leaves the segment", () => {
    const near = segmentCenter(TARGET);
    const started = tick(withCamera(positioned()), INSPECTION_TICKS - 2);

    const away = tick(
      stepCableMission({ ...started, rov: { ...started.rov, position: { x: near.x, y: near.y + 5 } } }),
      1,
    );
    const back: CableMissionState = {
      ...away,
      rov: { ...away.rov, position: { x: near.x, y: near.y } },
    };

    expect(isInspected(tick(back, INSPECTION_TICKS - 1), TARGET)).toBe(false);
    expect(isInspected(tick(back, INSPECTION_TICKS), TARGET)).toBe(true);
  });

  it("resets the streak when the light is switched off", () => {
    const started = tick(withCamera(positioned()), INSPECTION_TICKS - 2);
    const dark = applyCableAction(started, { type: "toggleCamera" });
    const relit = applyCableAction(tick(dark, 1), { type: "toggleCamera" });

    expect(isInspected(tick(relit, INSPECTION_TICKS - 1), TARGET)).toBe(false);
    expect(isInspected(tick(relit, INSPECTION_TICKS), TARGET)).toBe(true);
  });

  it("inspects every segment inside the 2-tile range, and nothing beyond", () => {
    // Segments are 2.67 tiles wide, so a camera over one centre covers its two
    // neighbours as well: 13.33 to 12.0 is 1.33 tiles.
    const state = tick(withCamera(positioned()), INSPECTION_TICKS);

    expect(isInspected(state, TARGET)).toBe(true);
    expect(isInspected(state, TARGET - 1)).toBe(true);
    expect(isInspected(state, TARGET + 1)).toBe(true);
    expect(isInspected(state, TARGET - 2)).toBe(false);
    expect(cableMetrics(state).inspectedSegments).toBe(3);
  });

  it("inspects both neighbours when the ROV sits on their shared edge", () => {
    const boundary = { x: segmentEndX(TARGET), y: CABLE_Y };
    const state = tick(withCamera(positioned({ position: boundary })), INSPECTION_TICKS);

    expect(isInspected(state, TARGET)).toBe(true);
    expect(isInspected(state, TARGET + 1)).toBe(true);
    expect(cableMetrics(state).inspectedSegments).toBe(2);
  });

  it("publishes inspected segments in the mission snapshot", () => {
    const snapshot = toCableSnapshot(tick(withCamera(positioned()), INSPECTION_TICKS));
    const segment = snapshot.mission?.cable.segments.find((item) => item.index === TARGET);

    expect(segment?.inspected).toBe(true);
    expect(snapshot.metrics.inspectedSegments).toBeGreaterThanOrEqual(1);
    expect(snapshot.mission?.cable.segments).toHaveLength(12);
  });
});