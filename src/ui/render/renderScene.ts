import {
  CAMERA_CONE_DEGREES,
  CAMERA_RANGE,
  RECOVER_RADIUS,
  SONAR_COOLDOWN_TICKS,
  SONAR_RANGE,
  type ContactSnapshot,
  type MissionMetrics,
  type MissionSnapshot,
  type MissionStatus,
  type RovStatus,
  type SimulationPhase,
  type SimulationSnapshot,
} from "@/domain";

/**
 * Canvas contract — `docs/ARCHITECTURE.md` §6.
 *
 * 960 × 576 logical pixels: 40 × 24 tiles at 24 px. This module is a pure
 * function of the snapshot plus an optional ambient clock: no timers, no state,
 * no game rules, and it never touches domain state. Everything it draws is
 * derivable from `snapshot` (and `ambientMs`, used only for decorative motion
 * such as caustics, kelp, fish and bubbles). Hidden anomalies are never drawn:
 * contacts come only from `snapshot.mission.contacts`, which the domain already
 * filters (`ARCHITECTURE.md` §6, anti-leak rule).
 *
 * The drawing primitives are deliberately limited to the Canvas 2D subset
 * exercised by the renderer smoke tests (`fillRect`, `strokeRect`, `arc`,
 * `moveTo`/`lineTo`, `fill`, `stroke`, `fillText`, `createLinearGradient`, …).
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
  briefing: 0.28,
  running: 0,
  ended: 0.5,
};

const GRID_MINOR = "rgba(148, 197, 214, 0.03)";
const GRID_MAJOR = "rgba(148, 197, 214, 0.07)";
const FRAME_ACCENT = "rgba(94, 234, 212, 0.22)";
const FRAME_ACCENT_ENDED = "rgba(94, 234, 212, 0.42)";
const MAJOR_EVERY = 5;

const CABLE_PENDING = "#fbbf24";
const CABLE_INSPECTED = "#34d399";
const CONTACT_DETECTED = "#fca5a5";
const CONTACT_DIAGNOSED = "#fbbf24";
const CONTACT_REPAIRED = "#34d399";
const PROGRESS_TRACK = "rgba(15, 23, 42, 0.82)";
const PROGRESS_FILL = "#fde68a";
const CONTACT_SIZE = 6;
const PROGRESS_WIDTH = 26;
const PROGRESS_HEIGHT = 3;
const LABEL_FONT = "600 11px 'Segoe UI', system-ui, sans-serif";
const TAG_BG = "rgba(4, 13, 25, 0.82)";
const TAG_BORDER = "rgba(148, 197, 214, 0.35)";
const ROV_ACCENT = "#5eead4";

const SAND_TEXT = "rgba(226, 240, 200, 0.10)";
const ROCK_TOP = "#334155";
const ROCK_BOTTOM = "#1e293b";
const CORAL_TONES = [
  "rgba(251, 113, 133, 0.42)",
  "rgba(244, 114, 182, 0.34)",
  "rgba(251, 191, 36, 0.32)",
  "rgba(165, 180, 252, 0.34)",
];

/** Deterministic pseudo-random in [0, 1) for fixed decor coordinates. */
function hash01(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

interface DecorPoint {
  readonly x: number;
  readonly y: number;
  readonly phase: number;
  readonly size: number;
}

/** Fixed sea-life anchors in tile coordinates (never derived from anomalies). */
const KELP: readonly DecorPoint[] = Array.from({ length: 20 }, (_, index) => ({
  x: 1.2 + hash01(index, 11) * 37.6,
  y: 14.6 + hash01(index, 12) * 8.4,
  phase: hash01(index, 13) * Math.PI * 2,
  size: 0.75 + hash01(index, 14) * 0.7,
}));

const CORAL: readonly DecorPoint[] = Array.from({ length: 16 }, (_, index) => ({
  x: 1.5 + hash01(index, 21) * 37,
  y: 0.9 + hash01(index, 22) * 9.4,
  phase: hash01(index, 23) * Math.PI * 2,
  size: 0.8 + hash01(index, 24) * 0.8,
}));

const VENTS: readonly DecorPoint[] = [
  { x: 15.5, y: 20.4, phase: 0, size: 1 },
  { x: 34.2, y: 19.2, phase: 1.7, size: 1.2 },
  { x: 6.4, y: 3.6, phase: 3.1, size: 0.9 },
];

const SHELLS: readonly DecorPoint[] = Array.from({ length: 24 }, (_, index) => ({
  x: 0.8 + hash01(index, 31) * 38.4,
  y: 15.2 + hash01(index, 32) * 8,
  phase: 0,
  size: 0.7 + hash01(index, 33) * 0.9,
}));

interface FishPath {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly phase: number;
  readonly speed: number;
  readonly count: number;
  readonly color: string;
}

/** Two small decorative schools on fixed elliptical paths. */
const FISH_SCHOOLS: readonly FishPath[] = [
  { cx: 20, cy: 4.4, rx: 7, ry: 1.3, phase: 0.4, speed: 0.00022, count: 6, color: "rgba(125, 211, 252, 0.30)" },
  { cx: 17, cy: 20.2, rx: 5.5, ry: 1.1, phase: 2.6, speed: 0.00018, count: 5, color: "rgba(94, 234, 212, 0.26)" },
];

const CONTACT_STYLE: Record<
  ContactSnapshot["status"],
  { readonly color: string; readonly glow: string }
> = {
  detected: { color: CONTACT_DETECTED, glow: "rgba(252, 165, 165, 0.16)" },
  diagnosed: { color: CONTACT_DIAGNOSED, glow: "rgba(251, 191, 36, 0.16)" },
  repaired: { color: CONTACT_REPAIRED, glow: "rgba(52, 211, 153, 0.16)" },
};

/**
 * Draws one frame of the mission view.
 *
 * Draw order follows `docs/ARCHITECTURE.md` §6: water column and seabed,
 * light shafts, grid, current zones, sea-life decor, structures, cable,
 * vessel, fish, contacts (detected, diagnosed and repaired), tether, ROV,
 * sonar ring, camera cone, phase tint, frame and mission overlay.
 *
 * `ambientMs` only drives decorative motion; pass 0 (the default) for a
 * deterministic still frame. Hidden anomalies are never drawn.
 */
export function drawScene(
  ctx: CanvasRenderingContext2D,
  snapshot: SimulationSnapshot<MissionMetrics>,
  view: RenderView = DEFAULT_VIEW,
  ambientMs = 0,
): void {
  const width = view.columns * view.tileSize;
  const height = view.rows * view.tileSize;
  const mission = snapshot.mission;
  const ambient = Number.isFinite(ambientMs) ? ambientMs : 0;

  drawWater(ctx, width, height);
  drawLightShafts(ctx, width, height, ambient);
  drawGrid(ctx, view);

  if (mission) {
    const scale = view.tileSize / mission.tileSize;
    drawCurrents(ctx, mission, scale, ambient);
    drawSeabedLife(ctx, mission, scale, width, height, ambient);
    drawStructures(ctx, mission, scale);
    drawCable(ctx, mission, scale);
    drawVessel(ctx, mission, scale, ambient);
    drawFish(ctx, scale, ambient);
    drawContacts(ctx, mission, scale, ambient);
    drawTether(ctx, mission, scale);
    drawRov(ctx, mission, scale, ambient);
    drawSonarRing(ctx, mission, scale, ambient);
    drawCameraCone(ctx, mission, scale);
  }

  drawPhaseTint(ctx, snapshot.phase, width, height);
  drawFrame(ctx, snapshot.phase, width, height);
  drawOverlay(ctx, snapshot, mission, width, height);
}

function drawWater(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#031120");
  gradient.addColorStop(0.34, "#06273a");
  gradient.addColorStop(0.62, "#0a3a47");
  gradient.addColorStop(0.82, "#0e4648");
  gradient.addColorStop(1, "#123f3d");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // Trench rock band at the deep (top) edge.
  const trench = ctx.createLinearGradient(0, 0, 0, height * 0.26);
  trench.addColorStop(0, "rgba(2, 8, 16, 0.85)");
  trench.addColorStop(1, "rgba(2, 8, 16, 0)");
  ctx.fillStyle = trench;
  ctx.fillRect(0, 0, width, height * 0.26);

  // Sunlit shallow shelf at the bottom.
  const shelfStart = height * 0.64;
  const sand = ctx.createLinearGradient(0, shelfStart, 0, height);
  sand.addColorStop(0, "rgba(28, 92, 88, 0)");
  sand.addColorStop(0.45, "rgba(34, 104, 94, 0.5)");
  sand.addColorStop(1, "rgba(46, 122, 102, 0.78)");
  ctx.fillStyle = sand;
  ctx.fillRect(0, shelfStart, width, height - shelfStart);
}

function drawLightShafts(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ambient: number,
): void {
  const shafts = 5;
  for (let index = 0; index < shafts; index += 1) {
    const sway = Math.sin(ambient * 0.00013 + index * 1.7) * 22;
    const x = ((index + 0.5) / shafts) * width + sway;
    const topWidth = 30 + (index % 2) * 22;
    const bottomWidth = topWidth + 84;
    const slant = 70 + index * 14;
    const bottom = height * 0.94;

    const shaft = ctx.createLinearGradient(0, 0, 0, bottom);
    shaft.addColorStop(0, "rgba(165, 243, 252, 0.11)");
    shaft.addColorStop(0.42, "rgba(125, 211, 252, 0.05)");
    shaft.addColorStop(1, "rgba(125, 211, 252, 0)");
    ctx.fillStyle = shaft;
    ctx.beginPath();
    ctx.moveTo(x - topWidth / 2, 0);
    ctx.lineTo(x + topWidth / 2, 0);
    ctx.lineTo(x + bottomWidth / 2 + slant, bottom);
    ctx.lineTo(x - bottomWidth / 2 + slant, bottom);
    ctx.closePath();
    ctx.fill();
  }

  // Slow caustic patches on the shelf.
  for (let index = 0; index < 7; index += 1) {
    const cx =
      (0.08 + index * 0.14) * width + Math.sin(ambient * 0.00019 + index * 2.1) * 16;
    const cy =
      height * (0.72 + (index % 3) * 0.075) + Math.cos(ambient * 0.00016 + index) * 7;
    const radius = 20 + (index % 3) * 12 + Math.sin(ambient * 0.00047 + index * 1.3) * 4;
    ctx.fillStyle = "rgba(186, 255, 236, 0.05)";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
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

function drawCurrents(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
  ambient: number,
): void {
  mission.currents.forEach((zone, zoneIndex) => {
    const x = zone.x * scale;
    const y = zone.y * scale;
    const width = zone.width * scale;
    const height = zone.height * scale;

    ctx.fillStyle = "rgba(56, 189, 248, 0.055)";
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = "rgba(56, 189, 248, 0.24)";
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    drawDriftArrow(ctx, x + width / 2, y + height / 2, zone.drift);

    const magnitude = Math.hypot(zone.drift.x, zone.drift.y);
    if (magnitude <= 0) {
      return;
    }
    const ux = zone.drift.x / magnitude;
    const uy = zone.drift.y / magnitude;
    for (let streak = 0; streak < 3; streak += 1) {
      const travel = ((ambient * 0.00008 * (0.6 + magnitude * 9) + streak / 3 + zoneIndex * 0.17) % 1 + 1) % 1;
      const anchorX = x + (0.18 + 0.64 * hash01(zoneIndex * 7 + streak, 5)) * width;
      const anchorY = y + (0.2 + 0.6 * hash01(zoneIndex * 7 + streak, 9)) * height;
      const ox = anchorX + ux * (travel - 0.5) * 26;
      const oy = anchorY + uy * (travel - 0.5) * 26;
      ctx.strokeStyle = "rgba(125, 211, 252, 0.26)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ox - ux * 7, oy - uy * 7);
      ctx.lineTo(ox + ux * 7, oy + uy * 7);
      ctx.stroke();
    }
  });
}

function drawDriftArrow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  drift: { readonly x: number; readonly y: number },
): void {
  if (drift.x === 0 && drift.y === 0) {
    return;
  }

  const angle = Math.atan2(drift.y, drift.x);
  const length = 14;
  const dx = Math.cos(angle) * length;
  const dy = Math.sin(angle) * length;
  const tipX = cx + dx / 2;
  const tipY = cy + dy / 2;

  ctx.strokeStyle = "rgba(56, 189, 248, 0.55)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cx - dx / 2, cy - dy / 2);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - Math.cos(angle - 0.4) * 6, tipY - Math.sin(angle - 0.4) * 6);
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(tipX - Math.cos(angle + 0.4) * 6, tipY - Math.sin(angle + 0.4) * 6);
  ctx.stroke();
}

/** True when a decorative anchor would sit inside a structure or the cable corridor. */
function decorBlocked(mission: MissionSnapshot, x: number, y: number, pad: number): boolean {
  if (Math.abs(y - mission.cable.y) < pad) {
    return true;
  }
  return mission.structures.some(
    (rect) =>
      x > rect.x - pad &&
      x < rect.x + rect.width + pad &&
      y > rect.y - pad &&
      y < rect.y + rect.height + pad,
  );
}

function drawSeabedLife(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
  width: number,
  height: number,
  ambient: number,
): void {
  // Sand ripples on the shallow shelf.
  ctx.lineWidth = 1;
  for (let row = 0; row < 5; row += 1) {
    const baseY = height * (0.74 + row * 0.052);
    ctx.strokeStyle = "rgba(190, 232, 200, 0.085)";
    ctx.beginPath();
    for (let column = 0; column <= 32; column += 1) {
      const x = (column / 32) * width;
      const y = baseY + Math.sin(column * 0.7 + row * 1.9) * 3 + Math.sin(ambient * 0.0004 + column * 0.35) * 0.8;
      if (column === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }

  // Sand grains.
  ctx.fillStyle = SAND_TEXT;
  for (let index = 0; index < 140; index += 1) {
    const x = hash01(index, 41) * width;
    const y = height * (0.68 + hash01(index, 42) * 0.3);
    ctx.fillRect(x, y, 1.6, 1.6);
  }

  // Shells and tiny starfish on the shelf.
  SHELLS.forEach((shell, index) => {
    const x = shell.x * scale;
    const y = shell.y * scale;
    if (decorBlocked(mission, shell.x, shell.y, 2.2)) {
      return;
    }
    ctx.strokeStyle = index % 2 === 0 ? "rgba(253, 230, 138, 0.22)" : "rgba(216, 180, 254, 0.2)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, 1.4 + shell.size * 1.6, 0, Math.PI * 2);
    ctx.stroke();
  });

  // Kelp stalks swaying on the shelf.
  KELP.forEach((stalk, index) => {
    if (decorBlocked(mission, stalk.x, stalk.y, 2.4)) {
      return;
    }
    const baseX = stalk.x * scale;
    const baseY = stalk.y * scale;
    const heightPx = 16 + stalk.size * 14;
    const sway = Math.sin(ambient * 0.0011 + stalk.phase) * 3.2;
    ctx.strokeStyle = index % 3 === 0 ? "rgba(45, 212, 191, 0.34)" : "rgba(34, 197, 94, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(baseX, baseY);
    for (let step = 1; step <= 5; step += 1) {
      const t = step / 5;
      const x = baseX + sway * t + Math.sin(stalk.phase + step * 0.9) * 1.6 * t;
      const y = baseY - heightPx * t;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.strokeStyle = "rgba(167, 243, 208, 0.20)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(baseX + 1.5, baseY - 2);
    ctx.lineTo(baseX + 1.5 + sway * 0.8, baseY - heightPx * 0.85);
    ctx.stroke();
  });

  // Coral clusters in the trench and mid-water rocks.
  CORAL.forEach((cluster, index) => {
    if (decorBlocked(mission, cluster.x, cluster.y, 1.6)) {
      return;
    }
    const cx = cluster.x * scale;
    const cy = cluster.y * scale;
    const radius = 2.2 + cluster.size * 2.4;
    for (let lobe = 0; lobe < 4; lobe += 1) {
      const angle = cluster.phase + lobe * 1.57;
      const lx = cx + Math.cos(angle) * radius * 0.9;
      const ly = cy + Math.sin(angle) * radius * 0.65;
      ctx.fillStyle = CORAL_TONES[(index + lobe) % CORAL_TONES.length] ?? CORAL_TONES[0]!;
      ctx.beginPath();
      ctx.arc(lx, ly, radius * (0.55 + (lobe % 2) * 0.2), 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // Bubble streams from hydrothermal vents.
  VENTS.forEach((vent, ventIndex) => {
    const vx = vent.x * scale;
    const vy = vent.y * scale;
    for (let bubble = 0; bubble < 4; bubble += 1) {
      const t = (((ambient * 0.00006 * vent.size + bubble / 4 + vent.phase) % 1) + 1) % 1;
      const bx = vx + Math.sin(vent.phase + bubble * 1.8 + ambient * 0.0006) * 3.5;
      const by = vy - t * 30;
      ctx.strokeStyle = `rgba(186, 254, 255, ${(0.32 * (1 - t)).toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bx, by, 1.2 + t * 1.6 + (ventIndex % 2) * 0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}

function drawStructures(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
): void {
  mission.structures.forEach((structure, index) => {
    const x = structure.x * scale;
    const y = structure.y * scale;
    const width = structure.width * scale;
    const height = structure.height * scale;

    // Soft drop shadow.
    ctx.fillStyle = "rgba(2, 8, 18, 0.42)";
    ctx.fillRect(x + 3, y + 4, width, height);

    const rock = ctx.createLinearGradient(0, y, 0, y + height);
    rock.addColorStop(0, ROCK_TOP);
    rock.addColorStop(1, ROCK_BOTTOM);
    ctx.fillStyle = rock;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 2, y + height);
    ctx.lineTo(x - 2, y + height * 0.55);
    ctx.lineTo(x + 3, y + 1);
    ctx.lineTo(x + width * 0.45, y - 2);
    ctx.lineTo(x + width - 3, y + 2);
    ctx.lineTo(x + width + 2, y + height * 0.6);
    ctx.lineTo(x + width - 2, y + height);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rock facets.
    ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 4, y + height * 0.5);
    ctx.lineTo(x + width * 0.45, y + height * 0.78);
    ctx.lineTo(x + width - 4, y + height * 0.4);
    ctx.stroke();

    // Coral caps on the outcrop.
    for (let tuft = 0; tuft < 5; tuft += 1) {
      const tx = x + (0.12 + 0.76 * hash01(index * 11 + tuft, 51)) * width;
      const ty = y + (0.1 + 0.8 * hash01(index * 11 + tuft, 52)) * height;
      ctx.fillStyle = CORAL_TONES[(index + tuft) % CORAL_TONES.length] ?? CORAL_TONES[0]!;
      ctx.beginPath();
      ctx.arc(tx, ty, 2 + hash01(index * 11 + tuft, 53) * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function drawCable(ctx: CanvasRenderingContext2D, mission: MissionSnapshot, scale: number): void {
  const y = mission.cable.y * scale;

  for (const segment of mission.cable.segments) {
    const startX = segment.startX * scale;
    const endX = segment.endX * scale;
    const color = segment.inspected ? CABLE_INSPECTED : CABLE_PENDING;

    // Soft halo under the cable.
    ctx.strokeStyle = segment.inspected
      ? "rgba(52, 211, 153, 0.16)"
      : "rgba(251, 191, 36, 0.11)";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(startX, y);
    ctx.lineTo(endX, y);
    ctx.stroke();

    // Main cable: dashed amber while uninspected, solid emerald once inspected.
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.setLineDash(segment.inspected ? [] : [7, 4]);
    ctx.beginPath();
    ctx.moveTo(startX, y);
    ctx.lineTo(endX, y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Specular highlight.
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(startX, y - 1.4);
    ctx.lineTo(endX, y - 1.4);
    ctx.stroke();

    // Junction node at the start of the segment.
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(startX, y, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#04121f";
    ctx.beginPath();
    ctx.arc(startX, y, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }

  const last = mission.cable.segments[mission.cable.segments.length - 1];
  if (last) {
    const endX = last.endX * scale;
    ctx.fillStyle = last.inspected ? CABLE_INSPECTED : CABLE_PENDING;
    ctx.beginPath();
    ctx.arc(endX, y, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Dark label chip with centered or left-aligned text; keeps labels readable over art. */
function drawTag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  color: string,
  align: "left" | "center",
): void {
  const width = text.length * 6.2 + 12;
  const left = align === "center" ? x - width / 2 : x;
  const top = y - 8;

  ctx.fillStyle = TAG_BG;
  ctx.fillRect(left, top, width, 16);
  ctx.strokeStyle = TAG_BORDER;
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, top + 0.5, width - 1, 15);

  ctx.fillStyle = color;
  ctx.font = LABEL_FONT;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, left + 6, y + 0.5);
}

function drawVessel(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
  ambient: number,
): void {
  const x = mission.vessel.x * scale;
  const y = mission.vessel.y * scale;
  const rovDistance = Math.hypot(
    mission.rov.x - mission.vessel.x,
    mission.rov.y - mission.vessel.y,
  );
  const inRange = rovDistance <= RECOVER_RADIUS;

  // Wake ripples.
  for (let ring = 0; ring < 2; ring += 1) {
    const t = (((ambient * 0.000035 + ring * 0.5) % 1) + 1) % 1;
    ctx.strokeStyle = `rgba(186, 254, 255, ${(0.14 * (1 - t)).toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, 19 + t * 20, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Recovery radius (1 tile) ring.
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = inRange ? "rgba(52, 211, 153, 0.9)" : "rgba(148, 197, 214, 0.38)";
  ctx.lineWidth = inRange ? 1.8 : 1.1;
  ctx.beginPath();
  ctx.arc(x, y, RECOVER_RADIUS * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Hull shadow.
  ctx.fillStyle = "rgba(2, 8, 18, 0.45)";
  ctx.beginPath();
  ctx.arc(x + 2, y + 3, 15, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(x, y);

  // Hull (bow pointing east along the cable).
  ctx.fillStyle = "#dbe7f3";
  ctx.strokeStyle = "#0b1c2c";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-16, -7);
  ctx.lineTo(8, -7);
  ctx.lineTo(17, 0);
  ctx.lineTo(8, 7);
  ctx.lineTo(-16, 7);
  ctx.lineTo(-12, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Deck and cabin.
  ctx.fillStyle = "#94a3b8";
  ctx.fillRect(-11, -4.2, 15, 8.4);
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(-3, -3, 6.5, 6);
  ctx.fillStyle = "#fde68a";
  ctx.fillRect(-1.4, -1.8, 1.6, 1.6);
  ctx.fillRect(1.4, -1.8, 1.6, 1.6);
  ctx.fillRect(-1.4, 0.6, 1.6, 1.6);
  ctx.fillRect(1.4, 0.6, 1.6, 1.6);

  // Mast and bow light.
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-7, 0);
  ctx.lineTo(-7, -13);
  ctx.stroke();
  ctx.fillStyle = inRange ? "#34d399" : ROV_ACCENT;
  ctx.beginPath();
  ctx.arc(15, 0, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawTag(ctx, x, y - 34, "VESSEL · HOME", inRange ? "#6ee7b7" : "#e2e8f0", "center");
}

function drawFish(ctx: CanvasRenderingContext2D, scale: number, ambient: number): void {
  for (const school of FISH_SCHOOLS) {
    for (let fish = 0; fish < school.count; fish += 1) {
      const angle = ambient * school.speed + school.phase + (fish * Math.PI * 2) / school.count;
      const px = (school.cx + Math.cos(angle) * school.rx) * scale;
      const py = (school.cy + Math.sin(angle) * school.ry) * scale + Math.sin(angle * 3 + fish) * 2;
      const heading = Math.atan2(
        Math.cos(angle) * school.ry,
        -Math.sin(angle) * school.rx,
      );
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(heading);
      ctx.fillStyle = school.color;
      ctx.beginPath();
      ctx.moveTo(5.5, 0);
      ctx.lineTo(-4, 2.4);
      ctx.lineTo(-2, 0);
      ctx.lineTo(-4, -2.4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawContacts(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
  ambient: number,
): void {
  for (const contact of mission.contacts) {
    const x = contact.x * scale;
    const y = contact.y * scale;
    const size = CONTACT_SIZE;
    const style = CONTACT_STYLE[contact.status];

    // Halo (pulsing slightly for detected contacts).
    const haloRadius =
      contact.status === "detected" ? 12 + Math.sin(ambient * 0.004) * 1.4 : 11.5;
    ctx.fillStyle = style.glow;
    ctx.beginPath();
    ctx.arc(x, y, haloRadius, 0, Math.PI * 2);
    ctx.fill();

    // Diamond marker.
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size, y);
    ctx.closePath();
    ctx.fillStyle = style.color;
    ctx.fill();
    ctx.strokeStyle = "rgba(6, 15, 28, 0.9)";
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.fillStyle = "rgba(6, 15, 28, 0.55)";
    ctx.beginPath();
    ctx.arc(x, y, 1.6, 0, Math.PI * 2);
    ctx.fill();

    // Anti-leak: a `detected` contact has no type/severity in the snapshot, so
    // only its id is drawn. Badges and repair progress read the typed union.
    const label =
      contact.status === "detected"
        ? contact.id
        : contact.status === "diagnosed"
          ? `${contact.id} ${contact.type} S${contact.severity}`
          : `${contact.id} ${contact.type} S${contact.severity} repaired`;

    drawTag(ctx, x, y - 18, label, style.color, "center");

    if (contact.status === "diagnosed") {
      // Visual scaling only: both numbers come from the domain snapshot.
      const ratio =
        contact.repairTicksRequired > 0
          ? Math.min(Math.max(contact.repairProgress / contact.repairTicksRequired, 0), 1)
          : 0;
      const barX = x - PROGRESS_WIDTH / 2;
      const barY = y + 11;
      ctx.fillStyle = PROGRESS_TRACK;
      ctx.fillRect(barX, barY, PROGRESS_WIDTH, PROGRESS_HEIGHT);
      ctx.fillStyle = PROGRESS_FILL;
      ctx.fillRect(barX, barY, PROGRESS_WIDTH * ratio, PROGRESS_HEIGHT);
    }
  }
}

function drawTether(ctx: CanvasRenderingContext2D, mission: MissionSnapshot, scale: number): void {
  const vx = mission.vessel.x * scale;
  const vy = mission.vessel.y * scale;
  const rx = mission.rov.x * scale;
  const ry = mission.rov.y * scale;

  ctx.strokeStyle = "rgba(94, 234, 212, 0.16)";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(vx, vy);
  ctx.lineTo(rx, ry);
  ctx.stroke();

  ctx.strokeStyle = "rgba(94, 234, 212, 0.55)";
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(vx, vy);
  ctx.lineTo(rx, ry);
  ctx.stroke();
  ctx.setLineDash([]);
}

function rovColor(status: RovStatus): string {
  switch (status) {
    case "lost":
      return "#ef4444";
    case "recovered":
      return "#94a3b8";
    case "docked":
      return "#cbd5e1";
    default:
      return "#5eead4";
  }
}

function drawRov(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
  ambient: number,
): void {
  const rov = mission.rov;
  const x = rov.x * scale;
  const y = rov.y * scale;
  const angle = Math.atan2(rov.heading.y, rov.heading.x);
  const color = rovColor(rov.status);

  // Soft shadow.
  ctx.fillStyle = "rgba(2, 8, 18, 0.45)";
  ctx.beginPath();
  ctx.arc(x + 1.5, y + 2, 10, 0, Math.PI * 2);
  ctx.fill();

  // Status pulse ring.
  const pulse = 12.5 + Math.sin(ambient * 0.003) * 1.2;
  ctx.strokeStyle = rov.status === "lost" ? "rgba(239, 68, 68, 0.5)" : "rgba(94, 234, 212, 0.3)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, pulse, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Thruster pods.
  ctx.fillStyle = "#0f766e";
  ctx.fillRect(-10, -7.5, 5, 3);
  ctx.fillRect(-10, 4.5, 5, 3);

  // Hull.
  ctx.fillStyle = color;
  ctx.strokeStyle = "rgba(6, 15, 28, 0.9)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(11, 0);
  ctx.lineTo(3, -5.5);
  ctx.lineTo(-8, -4.5);
  ctx.lineTo(-8, 4.5);
  ctx.lineTo(3, 5.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cockpit and bow lamp.
  ctx.fillStyle = "rgba(6, 15, 28, 0.65)";
  ctx.beginPath();
  ctx.arc(1, 0, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f8fafc";
  ctx.beginPath();
  ctx.arc(7, 0, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Rising bubbles while the ROV is deployed.
  if (rov.status === "deployed" || rov.status === "active" || rov.status === "returning") {
    for (let bubble = 0; bubble < 3; bubble += 1) {
      const t = (((ambient * 0.00009 + bubble / 3) % 1) + 1) % 1;
      const bx = x - 3 + Math.sin(ambient * 0.001 + bubble * 2) * 3;
      const by = y + 7 + t * 15;
      ctx.strokeStyle = `rgba(186, 254, 255, ${(0.34 * (1 - t)).toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(bx, by, 1.2 + t * 1.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawTag(ctx, x, y - 16, "ROV", color, "center");
}

function drawSonarRing(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
  ambient: number,
): void {
  const ratio = mission.rov.sonarCooldown / SONAR_COOLDOWN_TICKS;
  if (ratio <= 0) {
    return;
  }

  const radius = SONAR_RANGE * scale;
  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = `rgba(56, 189, 248, ${(0.15 + 0.4 * ratio).toFixed(3)})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(mission.rov.x * scale, mission.rov.y * scale, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Expanding pulse travelling outward with the cooldown.
  for (let wave = 0; wave < 2; wave += 1) {
    const t = ((((1 - ratio) * 1.8 + wave * 0.5 + ambient * 0.0002) % 1) + 1) % 1;
    ctx.strokeStyle = `rgba(125, 211, 252, ${(0.32 * (1 - t)).toFixed(3)})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(
      mission.rov.x * scale,
      mission.rov.y * scale,
      radius * (0.22 + 0.78 * t),
      0,
      Math.PI * 2,
    );
    ctx.stroke();
  }
}

function drawCameraCone(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
): void {
  if (!mission.rov.cameraOn) {
    return;
  }

  const x = mission.rov.x * scale;
  const y = mission.rov.y * scale;
  const angle = Math.atan2(mission.rov.heading.y, mission.rov.heading.x);
  const half = (CAMERA_CONE_DEGREES * Math.PI) / 360;
  const range = CAMERA_RANGE * scale;

  const beam = ctx.createLinearGradient(
    x,
    y,
    x + Math.cos(angle) * range,
    y + Math.sin(angle) * range,
  );
  beam.addColorStop(0, "rgba(253, 230, 138, 0.28)");
  beam.addColorStop(0.55, "rgba(253, 230, 138, 0.1)");
  beam.addColorStop(1, "rgba(253, 230, 138, 0)");

  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, range, angle - half, angle + half);
  ctx.closePath();
  ctx.fillStyle = beam;
  ctx.fill();
  ctx.strokeStyle = "rgba(253, 230, 138, 0.42)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // Soft light pool along the heading.
  ctx.strokeStyle = "rgba(253, 230, 138, 0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(angle) * 8, y + Math.sin(angle) * 8);
  ctx.lineTo(x + Math.cos(angle) * range * 0.95, y + Math.sin(angle) * range * 0.95);
  ctx.stroke();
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

  ctx.fillStyle = `rgba(3, 10, 20, ${dim})`;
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

  // Viewfinder corner brackets.
  const inset = 10;
  const arm = 22;
  ctx.strokeStyle = phase === "ended" ? "rgba(94, 234, 212, 0.55)" : "rgba(94, 234, 212, 0.35)";
  ctx.lineWidth = 2;
  const corners: readonly (readonly [number, number, number, number])[] = [
    [inset, inset, 1, 1],
    [width - inset, inset, -1, 1],
    [inset, height - inset, 1, -1],
    [width - inset, height - inset, -1, -1],
  ];
  for (const [cx, cy, sx, sy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + sx * arm, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + sy * arm);
    ctx.stroke();
  }
}

const OUTCOME_HEADLINES: Record<MissionStatus, string> = {
  planned: "MISSION ENDED",
  active: "MISSION ENDED",
  success: "MISSION SUCCESS",
  partial: "MISSION PARTIAL",
  aborted: "MISSION ABORTED",
  failed: "MISSION FAILED",
};

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  snapshot: SimulationSnapshot<MissionMetrics>,
  mission: MissionSnapshot | undefined,
  width: number,
  height: number,
): void {
  if (snapshot.phase === "running") {
    return;
  }

  const headline =
    snapshot.phase === "briefing"
      ? "BRIEFING — PRESS START"
      : mission
        ? OUTCOME_HEADLINES[mission.status]
        : "MISSION ENDED";

  const centreX = width / 2;
  const centreY = height / 2;
  const panelWidth = 420;
  const panelHeight = 86;

  ctx.save();
  ctx.fillStyle = "rgba(3, 11, 22, 0.78)";
  ctx.fillRect(centreX - panelWidth / 2, centreY - panelHeight / 2 - 10, panelWidth, panelHeight);
  ctx.strokeStyle = "rgba(94, 234, 212, 0.35)";
  ctx.lineWidth = 1;
  ctx.strokeRect(
    centreX - panelWidth / 2 + 0.5,
    centreY - panelHeight / 2 - 9.5,
    panelWidth - 1,
    panelHeight - 1,
  );

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "700 20px 'Segoe UI', system-ui, sans-serif";
  ctx.fillStyle = "rgba(230, 237, 247, 0.95)";
  ctx.fillText(headline, centreX, centreY - 8);

  if (mission) {
    ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "rgba(147, 164, 193, 0.95)";
    ctx.fillText(`tick ${mission.clock} / ${mission.deadline}`, centreX, centreY + 18);
  }
  ctx.restore();
}
