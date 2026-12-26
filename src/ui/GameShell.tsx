"use client";

import { useCallback, useState } from "react";
import {
  createCableMission,
  createEngine,
  MISSION_COST,
  SONAR_COST,
  type CableMissionState,
  type DomainAction,
  type Engine,
  type MissionMetrics,
  type MissionStatus,
  type RovStatus,
  type ScoreBreakdown,
  type SimulationSnapshot,
  type SpeedMode,
} from "@/domain";
import { GameCanvas } from "@/ui/game/GameCanvas";
import { useGameLoop } from "@/ui/game/useGameLoop";
import { useKeyboard } from "@/ui/game/useKeyboard";
import {
  formatCredits,
  formatScore,
  formatSignedCredits,
  formatSignedInteger,
} from "@/ui/format";

const MISSION_STATUS_LABELS: Record<MissionStatus, string> = {
  planned: "Planned",
  active: "In progress",
  aborted: "Aborted",
  success: "Success",
  partial: "Partial",
  failed: "Failed",
};

const ROV_STATUS_LABELS: Record<RovStatus, string> = {
  docked: "Docked",
  deployed: "Deployed",
  active: "Active",
  returning: "Returning",
  recovered: "Recovered",
  lost: "Lost",
};

const SPEED_LABELS: Record<SpeedMode, string> = {
  eco: "Eco",
  normal: "Normal",
  boost: "Boost",
};

const SPEED_OPTIONS: readonly { readonly mode: SpeedMode; readonly payload: number }[] = [
  { mode: "eco", payload: 0 },
  { mode: "normal", payload: 1 },
  { mode: "boost", payload: 2 },
];

const SCORE_LABELS: Record<string, string> = {
  coverage: "Coverage",
  detection: "Detection",
  diagnosis: "Diagnosis",
  repair: "Repair",
  efficiency: "Efficiency",
};

interface ViewState {
  readonly snapshot: SimulationSnapshot<MissionMetrics>;
  readonly score: ScoreBreakdown;
}

interface Session {
  readonly engine: Engine<CableMissionState, MissionMetrics>;
  readonly view: ViewState;
}

function createSession(seed: number): Session {
  const engine = createEngine(createCableMission(seed), { seed });
  return { engine, view: { snapshot: engine.snapshot(), score: engine.score() } };
}

function formatMetric(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function toMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Unexpected simulation error";
}

export function GameShell({ seed }: { seed: number }) {
  const [session, setSession] = useState<Session>(() => createSession(seed));
  const [error, setError] = useState<string | null>(null);
  // The loop is armed by the player: `briefing` is tick 0, and the ROV starts
  // docked (ARCHITECTURE.md §5, PRD.md §8.1).
  const [started, setStarted] = useState(false);

  const { engine, view } = session;
  const { snapshot, score } = view;
  const mission = snapshot.mission;
  const metrics = snapshot.metrics;
  const result = mission?.result;
  const ended = snapshot.phase === "ended";

  const rovStatus = mission?.rov.status ?? "docked";
  const pilotable =
    rovStatus === "deployed" || rovStatus === "active" || rovStatus === "returning";

  const publish = useCallback(
    (next: SimulationSnapshot<MissionMetrics>) => {
      setSession({ engine, view: { snapshot: next, score: engine.score() } });
      setError(null);
    },
    [engine],
  );

  /** Applies up to `ticks` fixed domain steps and publishes one snapshot. */
  const advance = useCallback(
    (ticks: number) => {
      if (ticks <= 0) {
        return;
      }
      try {
        let next = engine.snapshot();
        for (let index = 0; index < ticks && next.phase !== "ended"; index += 1) {
          next = engine.tick();
        }
        publish(next);
      } catch (cause) {
        setError(toMessage(cause));
      }
    },
    [engine, publish],
  );

  const dispatch = useCallback(
    (intent: DomainAction) => {
      try {
        publish(engine.dispatch(intent));
      } catch (cause) {
        setError(toMessage(cause));
      }
    },
    [engine, publish],
  );

  const togglePause = useCallback(() => {
    if (ended) {
      return;
    }
    setStarted((current) => !current);
  }, [ended]);

  /** `F` / primary button: deploy while docked, otherwise recover. */
  const primaryAction = useCallback(() => {
    if (ended) {
      return;
    }
    if (rovStatus === "docked") {
      dispatch({ type: "deploy" });
    } else if (pilotable) {
      dispatch({ type: "recover" });
    }
  }, [dispatch, ended, pilotable, rovStatus]);

  const restart = useCallback(() => {
    setSession(createSession(seed));
    setStarted(false);
    setError(null);
  }, [seed]);

  useGameLoop({ enabled: started && !ended, onAdvance: advance });
  useKeyboard({
    enabled: started && !ended,
    canPilot: pilotable,
    onIntent: dispatch,
    onPrimaryAction: primaryAction,
    onTogglePause: togglePause,
  });

  const pingDisabled =
    ended ||
    !pilotable ||
    (mission?.rov.sonarCooldown ?? 0) > 0 ||
    metrics.battery < SONAR_COST;

  const primaryLabel =
    rovStatus === "docked"
      ? `Deploy ROV · ${formatCredits(MISSION_COST)} cr (F)`
      : pilotable
        ? "Recover ROV (F)"
        : ROV_STATUS_LABELS[rovStatus];

  const metricRows = mission
    ? [
        { label: "Battery", value: `${metrics.battery.toFixed(1)} %` },
        { label: "Hull", value: `${metrics.hull.toFixed(1)} %` },
        { label: "Tool durability", value: `${metrics.tool.toFixed(1)} %` },
        { label: "Tether limit", value: `${formatMetric(metrics.tether)} tiles` },
        { label: "Clock", value: `${metrics.clock} / ${mission.deadline} ticks` },
        { label: "Cable inspected", value: `${metrics.inspectedSegments} / ${metrics.totalSegments}` },
        { label: "Detected", value: `${metrics.detectedAnomalies} / ${metrics.totalAnomalies}` },
        { label: "Diagnosed", value: `${metrics.diagnosedAnomalies} / ${metrics.totalAnomalies}` },
        { label: "Repaired", value: `${metrics.repairedAnomalies} / ${metrics.totalAnomalies}` },
      ]
    : Object.entries(metrics).map(([key, value]) => ({ label: key, value: formatMetric(value) }));

  return (
    <main className="game">
      <header className="game__header">
        <p className="eyebrow">M-01 · Cable inspection</p>
        <h1>OCEAN TECH</h1>
        <p className="lede">
          Inspect the twelve cable segments along the seabed, log sonar contacts, diagnose them
          with the camera and repair them with the arm before bringing the ROV home. The simulation
          is deterministic: the same seed and the same decisions always replay the same run.
        </p>
      </header>

      <GameCanvas snapshot={snapshot} />

      <section className="hud" aria-label="Session status">
        <div>
          <span className="hud__label">Mission</span>
          <strong>{mission ? MISSION_STATUS_LABELS[mission.status] : "No mission"}</strong>
        </div>
        <div>
          <span className="hud__label">ROV</span>
          <strong>{ROV_STATUS_LABELS[rovStatus]}</strong>
        </div>
        <div>
          <span className="hud__label">Speed</span>
          <strong>{mission ? SPEED_LABELS[mission.rov.speedMode] : "—"}</strong>
        </div>
        <div>
          <span className="hud__label">Score</span>
          <strong className="hud__score">{formatScore(score.total)}</strong>
        </div>
        <div>
          <span className="hud__label">Budget</span>
          <strong>{mission ? `${formatCredits(metrics.budget)} cr` : "—"}</strong>
        </div>
        <div>
          <span className="hud__label">Reputation</span>
          <strong>{mission ? formatMetric(metrics.reputation) : "—"}</strong>
        </div>
      </section>

      {ended && mission && result ? (
        <section className="panel outcome debrief" aria-label="Mission debrief">
          <p className="eyebrow">Mission debrief</p>
          <p className="outcome__status">{MISSION_STATUS_LABELS[mission.status]}</p>
          <dl className="debrief__grid">
            <div>
              <dt>Base score</dt>
              <dd>{formatScore(result.base)}</dd>
            </div>
            <div>
              <dt>Penalty</dt>
              <dd>{formatScore(result.penalty)}</dd>
            </div>
            <div>
              <dt>Final score</dt>
              <dd>{formatScore(result.score)}</dd>
            </div>
            <div>
              <dt>Payout</dt>
              <dd>{formatCredits(result.payout)} cr</dd>
            </div>
            <div>
              <dt>Net</dt>
              <dd>{formatSignedCredits(result.net)} cr</dd>
            </div>
            <div>
              <dt>Reputation change</dt>
              <dd>{formatSignedInteger(result.reputationDelta)}</dd>
            </div>
            <div>
              <dt>Missed anomalies</dt>
              <dd>{result.missedAnomalies}</dd>
            </div>
            <div>
              <dt>Budget</dt>
              <dd>{formatCredits(metrics.budget)} cr</dd>
            </div>
            <div>
              <dt>Reputation</dt>
              <dd>{formatMetric(metrics.reputation)}</dd>
            </div>
          </dl>
          <p className="hint">
            {metrics.repairedAnomalies} / {metrics.totalAnomalies} anomalies repaired ·{" "}
            {metrics.clock} / {mission.deadline} ticks · operating cost{" "}
            {formatCredits(MISSION_COST)} cr
          </p>
        </section>
      ) : null}

      <section className="panel" aria-label="Live metrics">
        <h2>Resources</h2>
        <ul className="metrics">
          {metricRows.map((row) => (
            <li key={row.label}>
              <span>{row.label}</span>
              <strong>{row.value}</strong>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel" aria-label="Controls">
        <h2>Controls</h2>
        <div className="controls">
          <button type="button" onClick={togglePause} disabled={ended}>
            {ended ? "Mission ended" : started ? "Pause (P)" : "Start mission (P)"}
          </button>
          <button
            type="button"
            onClick={primaryAction}
            disabled={ended || (!pilotable && rovStatus !== "docked")}
          >
            {primaryLabel}
          </button>
          {SPEED_OPTIONS.map((option) => (
            <button
              key={option.mode}
              type="button"
              className={mission?.rov.speedMode === option.mode ? undefined : "secondary"}
              onClick={() => dispatch({ type: "setSpeed", payload: { speed: option.payload } })}
              disabled={ended || !pilotable}
            >
              {SPEED_LABELS[option.mode]}
            </button>
          ))}
          <button
            type="button"
            onClick={() => dispatch({ type: "ping" })}
            disabled={pingDisabled}
          >
            Sonar ping (Q)
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: "toggleCamera" })}
            disabled={ended || !pilotable}
          >
            {mission?.rov.cameraOn ? "Light off (E)" : "Light on (E)"}
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: "repair" })}
            disabled={ended || !pilotable}
          >
            Repair arm (R)
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => dispatch({ type: "abort" })}
            disabled={ended || !pilotable}
          >
            Abort (Esc)
          </button>
          <button type="button" className="secondary" onClick={restart}>
            Restart
          </button>
        </div>
        <p className="hint">
          {ended
            ? "Mission over — restart to replay the same seed."
            : "WASD / arrows pilot · Shift boost · Q sonar · E light · R repair · F deploy or recover · Esc abort · P pause"}
        </p>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
      </section>

      <section className="panel" aria-label="Score breakdown">
        <h2>Score breakdown</h2>
        <ul className="score">
          {score.components.map((component) => (
            <li key={component.key}>
              <span>
                {SCORE_LABELS[component.key] ?? component.key} · weight {component.weight}
              </span>
              <span>{component.value.toFixed(1)}</span>
            </li>
          ))}
        </ul>
        {score.base !== undefined && score.penalty !== undefined ? (
          <dl className="score__totals" aria-label="Score totals">
            <div>
              <dt>Weighted base</dt>
              <dd>{formatScore(score.base)}</dd>
            </div>
            <div>
              <dt>Penalty</dt>
              <dd>{formatScore(score.penalty)}</dd>
            </div>
            <div>
              <dt>Final score</dt>
              <dd>{formatScore(score.total)}</dd>
            </div>
          </dl>
        ) : null}
        <p className="hint">
          Final score = clamped weighted base − penalty (see docs/DOMAIN_MODEL.md §9).
        </p>
      </section>
    </main>
  );
}
