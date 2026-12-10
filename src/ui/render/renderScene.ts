import type { SimulationPhase, SimulationSnapshot } from "@/domain";

/**
 * Canvas contract — `docs/ARCHITECTURE.md` §6.
 *
 * 960 × 576 logical pixels: 40 × 24 tiles at 24 px. This module is a pure
 * function of the snapshot: no timers, no state, no game rules, and it never
 * touches domain data. Everything it draws must be derivable from `snapshot`.
 */
export const TILE_SIZE = 24;
export const VIEW_COLUMNS = 40;
export const VIEW_ROWS = 24;
export const CANVAS_WIDTH = VIEW_COLUMNS * TILE_SIZE;
export const CANVAS_HEIGHT = VIEW_ROWS * TILE_SIZE;

/** Logical grid the renderer works in; injectable so tests and previews can shrink it. */
export interface RenderView {
  readonly columns: number;
  readonly rows: number;
  readonly tileSize: number;
}

export const DEFAULT_VIEW: RenderView = {
  columns: VIEW_COLUMNS,
  rows: VIEW_ROWS,
  tileSize: TILE_SIZE,
};

/** How much the seabed is dimmed for each lifecycle phase. */
const PHASE_DIM: Record<SimulationPhase, number> = {
  briefing: 0.32,
  running: 0,
  ended: 0.55,
};

const GRID_MINOR = "rgba(148, 197, 214, 0.07)";
const GRID_MAJOR = "rgba(148, 197, 214, 0.2)";
const FRAME_ACCENT = "rgba(94, 234, 212, 0.18)";
const FRAME_ACCENT_ENDED = "rgba(94, 234, 212, 0.35)";
const MAJOR_EVERY = 5;

/**
 * Draws one frame of the mission view.
 *
 * Draw order is contractual (`docs/ARCHITECTURE.md` §6). In M2 only the static
 * frame exists; world entities are listed below as `TODO(M3)` placeholders.
 */
export function drawScene(
  ctx: CanvasRenderingContext2D,
  snapshot: SimulationSnapshot,
  view: RenderView = DEFAULT_VIEW,
): void {
  const width = view.columns * view.tileSize;
  const height = view.rows * view.tileSize;

  drawSeabed(ctx, width, height);
  drawGrid(ctx, view);
  drawPhaseTint(ctx, snapshot.phase, width, height);
  drawFrame(ctx, snapshot.phase, width, height);

  // TODO(M3): draw current zones, cable segments, vessel, detected anomalies,
  // ROV, sonar ring and camera cone, in this order (ARCHITECTURE.md §6), once
  // the domain exposes the mission snapshot. Drawing them now would duplicate
  // domain facts in the UI layer.
}

function drawSeabed(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#0d2233");
  gradient.addColorStop(0.55, "#0a1a29");
  gradient.addColorStop(1, "#06121e");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

function drawGrid(ctx: CanvasRenderingContext2D, view: RenderView): void {
  const width = view.columns * view.tileSize;
  const height = view.rows * view.tileSize;

  ctx.lineWidth = 1;

  for (let column = 0; column <= view.columns; column += 1) {
    const x = column * view.tileSize + 0.5;
    ctx.strokeStyle = column % MAJOR_EVERY === 0 ? GRID_MAJOR : GRID_MINOR;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }

  for (let row = 0; row <= view.rows; row += 1) {
    const y = row * view.tileSize + 0.5;
    ctx.strokeStyle = row % MAJOR_EVERY === 0 ? GRID_MAJOR : GRID_MINOR;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

function drawPhaseTint(
  ctx: CanvasRenderingContext2D,
  phase: SimulationPhase,
  width: number,
  height: number,
): void {
  const dim = PHASE_DIM[phase];
  if (dim <= 0) {
    return;
  }

  ctx.fillStyle = `rgba(6, 14, 26, ${dim})`;
  ctx.fillRect(0, 0, width, height);
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  phase: SimulationPhase,
  width: number,
  height: number,
): void {
  ctx.lineWidth = 2;
  ctx.strokeStyle = phase === "ended" ? FRAME_ACCENT_ENDED : FRAME_ACCENT;
  ctx.strokeRect(1, 1, width - 2, height - 2);
}
