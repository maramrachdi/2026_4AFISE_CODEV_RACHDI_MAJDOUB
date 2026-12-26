import { describe, expect, it } from "vitest";
import {
  applyCableAction,
  createCableMission,
  createCableMissionState,
  createEngine,
  toCableSnapshot,
  type CableMissionState,
  type MissionMetrics,
  type SimulationSnapshot,
} from "@/domain";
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
interface RectCall {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface ContextStub {
  readonly ctx: CanvasRenderingContext2D;
  readonly calls: readonly string[];
  readonly texts: readonly string[];
  readonly rects: readonly RectCall[];
}

function createContextStub(): ContextStub {
  const calls: string[] = [];
  const texts: string[] = [];
  const rects: RectCall[] = [];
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
    textBaseline: "middle",
    createLinearGradient: () => gradient,
    fillRect: (x: number, y: number, w: number, h: number): void => {
      calls.push("fillRect");
      rects.push({ x, y, w, h });
    },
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
    fillText: (text: string): void => {
      calls.push("fillText");
      texts.push(text);
    },
  };

  return { ctx: stub as unknown as CanvasRenderingContext2D, calls, texts, rects };
}

const SMALL_VIEW: RenderView = { columns: 40, rows: 24, tileSize: 24 };

function baseState(seed: number): CableMissionState {
  return applyCableAction(
    { ...createCableMissionState(seed), currents: [] },
    { type: "deploy" },
  );
}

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

  it("draws contact badges and repair progress from the typed snapshot", () => {
    const base = baseState(7);
    const [diagnosed, repaired, detected, hidden] = base.anomalies;
    if (!diagnosed || !repaired || !detected || !hidden) {
      throw new Error("the mission generated fewer than four anomalies");
    }
    const crafted: CableMissionState = {
      ...base,
      anomalies: base.anomalies.map((anomaly) => {
        if (anomaly.id === diagnosed.id) {
          return { ...anomaly, status: "diagnosed" as const, repairProgress: 5 };
        }
        if (anomaly.id === repaired.id) {
          return { ...anomaly, status: "repaired" as const, repairProgress: 20 };
        }
        if (anomaly.id === detected.id) {
          return { ...anomaly, status: "detected" as const };
        }
        return anomaly;
      }),
    };
    const { ctx, texts, rects } = createContextStub();

    drawScene(ctx, toCableSnapshot(crafted), SMALL_VIEW);

    // Diagnosed and repaired contacts carry a type/severity badge.
    expect(texts).toContain(`${diagnosed.id} ${diagnosed.type} S${diagnosed.severity}`);
    expect(texts).toContain(`${repaired.id} ${repaired.type} S${repaired.severity} repaired`);
    // A detected contact stays position-only: its id is drawn, never its type.
    expect(texts).toContain(detected.id);
    expect(texts.filter((text) => text.startsWith(detected.id))).toEqual([detected.id]);
    // Hidden anomalies are never drawn.
    expect(texts).not.toContain(hidden.id);

    // The repair-progress bar scales with repairProgress / repairTicksRequired.
    const required = 10 * diagnosed.severity;
    const progressWidth = 26 * (5 / required);
    const progressBar = rects.find(
      (rect) => rect.h === 3 && Math.abs(rect.w - progressWidth) < 1e-9,
    );
    expect(progressBar).toBeDefined();
  });

  it("shows the terminal mission status on the end overlay", () => {
    const partial: SimulationSnapshot<MissionMetrics> = {
      ...toCableSnapshot(applyCableAction(baseState(7), { type: "recover" })),
      phase: "ended",
    };
    const partialStub = createContextStub();
    drawScene(partialStub.ctx, partial, SMALL_VIEW);
    expect(partialStub.texts).toContain("MISSION PARTIAL");

    const base = baseState(7);
    const victory = applyCableAction(
      {
        ...base,
        anomalies: base.anomalies.map((anomaly, index) =>
          index < 3 ? { ...anomaly, status: "repaired" as const } : anomaly,
        ),
      },
      { type: "recover" },
    );
    const success: SimulationSnapshot<MissionMetrics> = {
      ...toCableSnapshot(victory),
      phase: "ended",
    };
    const successStub = createContextStub();
    drawScene(successStub.ctx, success, SMALL_VIEW);
    expect(success.mission?.status).toBe("success");
    expect(successStub.texts).toContain("MISSION SUCCESS");
  });
});
