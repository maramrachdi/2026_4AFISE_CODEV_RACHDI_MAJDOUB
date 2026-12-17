import { describe, expect, it } from "vitest";
import { createCableMission, createEngine } from "@/domain";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  drawScene,
  type RenderView,
} from "@/ui/render/renderScene";

/**
 * Canvas renderer smoke tests — `docs/ARCHITECTURE.md` §6.
 *
 * The renderer is a pure function of the snapshot. A recording 2D-context stub
 * lets Node call it without a DOM and proves it draws the typed mission
 * snapshot (and still copes when no mission payload is present).
 */
interface ContextStub {
  readonly ctx: CanvasRenderingContext2D;
  readonly calls: readonly string[];
}

function createContextStub(): ContextStub {
  const calls: string[] = [];
  const record =
    (name: string) =>
    (..._args: unknown[]): void => {
      calls.push(name);
    };
  const gradient = { addColorStop: record("addColorStop") };

  const stub = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    createLinearGradient: () => gradient,
    fillRect: record("fillRect"),
    strokeRect: record("strokeRect"),
    beginPath: record("beginPath"),
    closePath: record("closePath"),
    moveTo: record("moveTo"),
    lineTo: record("lineTo"),
    arc: record("arc"),
    fill: record("fill"),
    stroke: record("stroke"),
    save: record("save"),
    restore: record("restore"),
    translate: record("translate"),
    rotate: record("rotate"),
    setLineDash: record("setLineDash"),
    fillText: record("fillText"),
  };

  return { ctx: stub as unknown as CanvasRenderingContext2D, calls };
}

const SMALL_VIEW: RenderView = { columns: 40, rows: 24, tileSize: 24 };

describe("canvas renderer", () => {
  it("keeps the 960 × 576 logical canvas", () => {
    expect(CANVAS_WIDTH).toBe(960);
    expect(CANVAS_HEIGHT).toBe(576);
  });

  it("draws a running mission snapshot without touching domain state", () => {
    const engine = createEngine(createCableMission(7), { seed: 7 });
    engine.dispatch({ type: "deploy" });
    engine.dispatch({ type: "toggleCamera" });
    engine.dispatch({ type: "ping" });
    const snapshot = engine.tick();
    const before = JSON.stringify(snapshot);
    const { ctx, calls } = createContextStub();

    expect(() => drawScene(ctx, snapshot, SMALL_VIEW)).not.toThrow();
    expect(calls).toContain("arc");
    expect(calls).toContain("fillText");
    // The renderer is read-only: drawing never mutates the snapshot.
    expect(JSON.stringify(snapshot)).toBe(before);
    expect(engine.snapshot()).toEqual(snapshot);
  });

  it("falls back to the static frame when no mission payload exists", () => {
    const engine = createEngine(createCableMission(7), { seed: 7 });
    const snapshot = engine.snapshot();
    const { ctx, calls } = createContextStub();

    expect(() => drawScene(ctx, { ...snapshot, mission: undefined }, SMALL_VIEW)).not.toThrow();
    expect(calls).toContain("fillRect");
    expect(calls).toContain("fillText");
  });
});
