import {
  CAMERA_CONE_DEGREES,
  CAMERA_RANGE,
  SONAR_COOLDOWN_TICKS,
  SONAR_RANGE,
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
 * function of the snapshot: no timers, no state, no game rules, and it never
 * touches domain state. Everything it draws must be derivable from `snapshot`.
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

const CABLE_PENDING = "#fbbf24";
const CABLE_INSPECTED = "#34d399";
const CONTACT_DETECTED = "#fca5a5";
const CONTACT_DIAGNOSED = "#fbbf24";
const CONTACT_REPAIRED = "#34d399";
const PROGRESS_TRACK = "rgba(15, 23, 42, 0.75)";
const PROGRESS_FILL = "#fde68a";
const CONTACT_SIZE = 5;
const PROGRESS_WIDTH = 26;
const PROGRESS_HEIGHT = 3;
const CURRENT_FILL = "rgba(56, 189, 248, 0.08)";
const CURRENT_STROKE = "rgba(56, 189, 248, 0.28)";
const STRUCTURE_FILL = "rgba(71, 85, 105, 0.55)";
const STRUCTURE_STROKE = "rgba(148, 163, 184, 0.5)";
const LABEL_FONT = "500 11px 'Segoe UI', system-ui, sans-serif";

/**
 * Draws one frame of the mission view.
 *
 * Draw order is contractual (`docs/ARCHITECTURE.md` §6): seabed depth bands,
 * current zones, structures, cable segments, vessel, contacts (detected,
 * diagnosed and repaired), ROV, sonar ring, camera cone, mission overlays.
 * Hidden anomalies are never drawn: contacts come only from
 * `snapshot.mission.contacts`, which the domain already filters
 * (`ARCHITECTURE.md` §6, anti-leak rule).
 */
export function drawScene(
  ctx: CanvasRenderingContext2D,
  snapshot: SimulationSnapshot<MissionMetrics>,
  view: RenderView = DEFAULT_VIEW,
): void {
  const width = view.columns * view.tileSize;
  const height = view.rows * view.tileSize;
  const mission = snapshot.mission;

  drawSeabed(ctx, width, height, mission?.rows ?? view.rows);
  drawGrid(ctx, view);

  if (mission) {
    const scale = view.tileSize / mission.tileSize;
    drawCurrents(ctx, mission, scale);
    drawStructures(ctx, mission, scale);
    drawCable(ctx, mission, scale);
    drawVessel(ctx, mission, scale);
    drawContacts(ctx, mission, scale);
    drawTether(ctx, mission, scale);
    drawRov(ctx, mission, scale);
    drawSonarRing(ctx, mission, scale);
    drawCameraCone(ctx, mission, scale);
  }

  drawPhaseTint(ctx, snapshot.phase, width, height);
  drawFrame(ctx, snapshot.phase, width, height);
  drawOverlay(ctx, snapshot, mission, width, height);
}

function drawSeabed(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  rows: number,
): void {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#0d2233");
  gradient.addColorStop(0.55, "#0a1a29");
  gradient.addColorStop(1, "#06121e");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // Depth bands: row 0 is the trench, the last row the shallow shelf.
  const bandHeight = height / Math.max(1, rows);
  for (let row = 0; row < rows; row += 1) {
    const shade = 0.05 * (1 - row / Math.max(1, rows - 1));
    ctx.fillStyle = `rgba(3, 10, 20, ${shade.toFixed(3)})`;
    ctx.fillRect(0, row * bandHeight, width, bandHeight);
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
): void {
  for (const zone of mission.currents) {
    const x = zone.x * scale;
    const y = zone.y * scale;
    const width = zone.width * scale;
    const height = zone.height * scale;

    ctx.fillStyle = CURRENT_FILL;
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = CURRENT_STROKE;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    drawDriftArrow(ctx, x + width / 2, y + height / 2, zone.drift);
  }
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

function drawStructures(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
): void {
  for (const structure of mission.structures) {
    const x = structure.x * scale;
    const y = structure.y * scale;
    const width = structure.width * scale;
    const height = structure.height * scale;

    ctx.fillStyle = STRUCTURE_FILL;
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = STRUCTURE_STROKE;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
  }
}

function drawCable(ctx: CanvasRenderingContext2D, mission: MissionSnapshot, scale: number): void {
  const y = mission.cable.y * scale;

  for (const segment of mission.cable.segments) {
    const startX = segment.startX * scale;
    const endX = segment.endX * scale;

    ctx.strokeStyle = segment.inspected ? CABLE_INSPECTED : CABLE_PENDING;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(startX, y);
    ctx.lineTo(endX, y);
    ctx.stroke();

    ctx.strokeStyle = "rgba(226, 232, 240, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(startX, y - 5);
    ctx.lineTo(startX, y + 5);
    ctx.stroke();
  }
}

function drawVessel(ctx: CanvasRenderingContext2D, mission: MissionSnapshot, scale: number): void {
  const x = mission.vessel.x * scale;
  const y = mission.vessel.y * scale;

  ctx.fillStyle = "rgba(226, 232, 240, 0.92)";
  ctx.beginPath();
  ctx.moveTo(x - 11, y);
  ctx.lineTo(x - 6, y - 6);
  ctx.lineTo(x + 6, y - 6);
  ctx.lineTo(x + 11, y);
  ctx.lineTo(x + 6, y + 6);
  ctx.lineTo(x - 6, y + 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.strokeStyle = "rgba(226, 232, 240, 0.7)";
  ctx.beginPath();
  ctx.moveTo(x, y - 6);
  ctx.lineTo(x, y - 14);
  ctx.stroke();
}

function drawContacts(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
): void {
  ctx.font = LABEL_FONT;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  for (const contact of mission.contacts) {
    const x = contact.x * scale;
    const y = contact.y * scale;
    const size = CONTACT_SIZE;
    const color =
      contact.status === "repaired"
        ? CONTACT_REPAIRED
        : contact.status === "diagnosed"
          ? CONTACT_DIAGNOSED
          : CONTACT_DETECTED;

    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size, y);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "rgba(15, 23, 42, 0.9)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Anti-leak: a `detected` contact has no type/severity in the snapshot, so
    // only its id is drawn. Badges and repair progress read the typed union.
    const label =
      contact.status === "detected"
        ? contact.id
        : contact.status === "diagnosed"
          ? `${contact.id} ${contact.type} S${contact.severity}`
          : `${contact.id} ${contact.type} S${contact.severity} repaired`;

    ctx.fillStyle = color;
    ctx.fillText(label, x + size + 3, contact.status === "diagnosed" ? y - 3 : y);

    if (contact.status === "diagnosed") {
      // Visual scaling only: both numbers come from the domain snapshot.
      const ratio =
        contact.repairTicksRequired > 0
          ? Math.min(Math.max(contact.repairProgress / contact.repairTicksRequired, 0), 1)
          : 0;
      const barX = x + size + 3;
      const barY = y + 6;
      ctx.fillStyle = PROGRESS_TRACK;
      ctx.fillRect(barX, barY, PROGRESS_WIDTH, PROGRESS_HEIGHT);
      ctx.fillStyle = PROGRESS_FILL;
      ctx.fillRect(barX, barY, PROGRESS_WIDTH * ratio, PROGRESS_HEIGHT);
    }
  }
}

function drawTether(ctx: CanvasRenderingContext2D, mission: MissionSnapshot, scale: number): void {
  ctx.strokeStyle = "rgba(94, 234, 212, 0.25)";
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(mission.vessel.x * scale, mission.vessel.y * scale);
  ctx.lineTo(mission.rov.x * scale, mission.rov.y * scale);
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

function drawRov(ctx: CanvasRenderingContext2D, mission: MissionSnapshot, scale: number): void {
  const x = mission.rov.x * scale;
  const y = mission.rov.y * scale;
  const angle = Math.atan2(mission.rov.heading.y, mission.rov.heading.x);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = rovColor(mission.rov.status);
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-5, 5);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-5, -5);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(15, 23, 42, 0.9)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawSonarRing(
  ctx: CanvasRenderingContext2D,
  mission: MissionSnapshot,
  scale: number,
): void {
  const ratio = mission.rov.sonarCooldown / SONAR_COOLDOWN_TICKS;
  if (ratio <= 0) {
    return;
  }

  ctx.setLineDash([6, 6]);
  ctx.strokeStyle = `rgba(56, 189, 248, ${(0.15 + 0.45 * ratio).toFixed(3)})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(mission.rov.x * scale, mission.rov.y * scale, SONAR_RANGE * scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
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

  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, CAMERA_RANGE * scale, angle - half, angle + half);
  ctx.closePath();
  ctx.fillStyle = "rgba(250, 204, 21, 0.12)";
  ctx.fill();
  ctx.strokeStyle = "rgba(250, 204, 21, 0.4)";
  ctx.lineWidth = 1;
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

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "600 20px 'Segoe UI', system-ui, sans-serif";
  ctx.fillStyle = "rgba(230, 237, 247, 0.92)";
  ctx.fillText(headline, width / 2, height / 2);

  if (mission) {
    ctx.font = "500 12px 'Segoe UI', system-ui, sans-serif";
    ctx.fillStyle = "rgba(147, 164, 193, 0.95)";
    ctx.fillText(`tick ${mission.clock} / ${mission.deadline}`, width / 2, height / 2 + 22);
  }
  ctx.restore();
}
