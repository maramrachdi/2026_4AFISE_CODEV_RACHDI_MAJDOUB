"use client";

import { useCallback, useState } from "react";
import {
  createCableMission,
  createEngine,
  MISSION_COST,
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
import {
  HOW_TO_PLAY_STEPS,
  LEGEND_ITEMS,
  RECOVER_WARNING,
  controlStates,
  nextObjective,
} from "@/ui/guidance";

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

type SessionState = "briefing" | "running" | "paused" | "ended";

const SESSION_LABELS: Record<SessionState, string> = {
  briefing: "Briefing",
  running: "Running",
  paused: "Paused",
  ended: "Ended",
};

const SESSION_CHIP_CLASS: Record<SessionState, string> = {
  briefing: "chip",
  running: "chip chip--live",
  paused: "chip chip--warn",
  ended: "chip chip--ended",
};

type StatTone = "accent" | "danger" | "warning" | "success";
type HudIconName = "mission" | "rov" | "battery" | "score" | "budget" | "reputation";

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

function Keycap({ children }: { readonly children: string }) {
  return <kbd className="keycap">{children}</kbd>;
}

function Keycaps({ keys }: { readonly keys: readonly string[] }) {
  return (
    <>
      {keys.map((key) => (
        <Keycap key={key}>{key}</Keycap>
      ))}
    </>
  );
}

function HudIcon({ name }: { readonly name: HudIconName }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === "mission" ? (
        <>
          <circle cx="12" cy="12" r="8" />
          <path d="M15.5 8.5l-2.2 4.8-4.8 2.2 2.2-4.8 4.8-2.2z" />
        </>
      ) : null}
      {name === "rov" ? (
        <>
          <rect x="4" y="8" width="13" height="8" rx="3" />
          <path d="M17 10h2.5a1.5 1.5 0 0 1 0 4H17M7.5 8V6M12.5 8V6M7.5 16v2M12.5 16v2" />
          <circle cx="9.5" cy="12" r="1.3" />
        </>
      ) : null}
      {name === "battery" ? (
        <>
          <rect x="2.5" y="7.5" width="16" height="9" rx="2" />
          <path d="M21 10v4M6 10.5v3M9.5 10.5v3M13 10.5v3" />
        </>
      ) : null}
      {name === "score" ? (
        <>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3.5" />
          <path d="M12 4V2M12 22v-2M4 12H2M22 12h-2" />
        </>
      ) : null}
      {name === "budget" ? (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7v10M14.5 9.2c-.6-.9-1.6-1.2-2.7-1.2-1.5 0-2.5.8-2.5 1.9 0 2.9 5.4 1.3 5.4 4.2 0 1.2-1.1 2-2.8 2-1.2 0-2.3-.4-3-1.3" />
        </>
      ) : null}
      {name === "reputation" ? (
        <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 16.9l-5.3 2.8 1.1-5.9L3.5 9.7l5.9-.8L12 3.5z" />
      ) : null}
    </svg>
  );
}

interface StatProps {
  readonly icon: HudIconName;
  readonly label: string;
  readonly value: string;
  readonly sub?: string;
  readonly tone?: StatTone;
  readonly percent?: number;
}

function Stat({ icon, label, value, sub, tone, percent }: StatProps) {
  return (
    <div className={`stat${tone ? ` stat--${tone}` : ""}`}>
      <div className="stat__top">
        <span className="stat__icon">
          <HudIcon name={icon} />
        </span>
        <span className="stat__label">{label}</span>
      </div>
      <strong className="stat__value">{value}</strong>
      {sub ? <span className="stat__sub">{sub}</span> : null}
      {percent !== undefined ? (
        <span className="stat__meter" aria-hidden="true">
          <i style={{ width: `${percent}%` }} />
        </span>
      ) : null}
    </div>
  );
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

  const objective = nextObjective(snapshot);
  const guidance = controlStates(snapshot);

  const sessionState: SessionState = ended
    ? "ended"
    : started
      ? "running"
      : snapshot.phase === "briefing"
        ? "briefing"
        : "paused";

  const pauseLabel = ended
    ? "Mission ended"
    : started
      ? "Pause"
      : snapshot.phase === "briefing"
        ? "Start mission"
        : "Resume";

  const primaryTitle =
    rovStatus === "docked"
      ? "Deploy ROV"
      : pilotable
        ? "Recover ROV"
        : ROV_STATUS_LABELS[rovStatus];

  const primarySub =
    rovStatus === "docked"
      ? `${formatCredits(MISSION_COST)} cr`
      : pilotable
        ? "ends mission"
        : (guidance.primary.reason ?? "");

  const reasons = ended
    ? ["Mission ended — restart to replay the same seed."]
    : Array.from(
        new Set(
          [guidance.primary.reason, guidance.pilot.reason, guidance.ping.reason].filter(
            (reason): reason is string => reason !== null,
          ),
        ),
      );

  const batteryTone: StatTone | undefined =
    mission && metrics.battery < 25 ? "danger" : undefined;
  const missionTone: StatTone | undefined =
    mission?.status === "success"
      ? "success"
      : mission?.status === "partial" ||
          mission?.status === "aborted" ||
          mission?.status === "failed"
        ? "warning"
        : undefined;
  const batteryPercent = Math.min(100, Math.max(0, metrics.battery));
  const cameraOn = Boolean(mission?.rov.cameraOn);

  const metricRows = mission
    ? [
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
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            <svg viewBox="0 0 48 48" width="44" height="44" fill="none">
              <circle cx="24" cy="24" r="21" stroke="currentColor" strokeOpacity="0.35" />
              <path
                d="M9 29c5-5.5 9 5.5 15 0s9 5.5 15 0"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <path
                d="M12 19c4-4 8 4 12 0s8 4 12 0"
                stroke="currentColor"
                strokeOpacity="0.55"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              <circle cx="24" cy="13" r="2.6" fill="currentColor" />
            </svg>
          </span>
          <div>
            <p className="eyebrow">M-01 · Subsea cable inspection</p>
            <h1>OCEAN TECH</h1>
          </div>
        </div>
        <div className="game__meta">
          <span className="chip" title="Deterministic simulation seed">
            Seed {seed}
          </span>
          <p className="lede">
            Pilot a work-class ROV along a deep-sea cable. Ping sonar to find contacts, light them
            up to diagnose, repair them with the arm, then bring the ROV home before the battery
            runs out. One seed, one deterministic dive.
          </p>
        </div>
      </header>

      {ended && mission && result ? (
        <section className="panel outcome debrief" aria-label="Mission debrief">
          <div className="debrief__head">
            <div>
              <p className="eyebrow">Mission debrief</p>
              <p className="outcome__status">{MISSION_STATUS_LABELS[mission.status]}</p>
            </div>
            <div className="debrief__actions">
              <span className="chip chip--ended">Result frozen</span>
              <button type="button" className="btn btn--secondary" onClick={restart}>
                Replay same seed
              </button>
            </div>
          </div>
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

      <div className="console">
        <section className="dive" aria-label="Dive viewport">
          <div className={`objective objective--${objective.tone}`} aria-label="Next action">
            <span className="objective__beacon" aria-hidden="true" />
            <div className="objective__copy">
              <p className="eyebrow">Next action</p>
              <strong className="objective__title">{objective.title}</strong>
              <p className="objective__detail">{objective.detail}</p>
            </div>
            <div className="objective__meta">
              {objective.keys.length > 0 ? (
                <span className="keycaps">
                  <Keycaps keys={objective.keys} />
                </span>
              ) : null}
              {mission ? (
                <span className="objective__clock">
                  <span className="objective__clock-label">Clock</span>
                  {mission.clock} / {mission.deadline}
                </span>
              ) : null}
            </div>
          </div>

          <GameCanvas snapshot={snapshot} />

          <div className="legend" aria-label="Map legend">
            <span className="legend__caption">Map legend</span>
            <ul className="legend__list">
              {LEGEND_ITEMS.map((item) => (
                <li key={item.key}>
                  <span className={`swatch swatch--${item.key}`} aria-hidden="true" />
                  <span>{item.label}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="panel controls-panel" aria-label="Controls">
          <div className="panel__head">
            <h2>Controls</h2>
            <span className={SESSION_CHIP_CLASS[sessionState]}>
              {SESSION_LABELS[sessionState]}
            </span>
          </div>

          <div className="control-group">
            <div className="control-row control-row--two">
              <button
                type="button"
                className="btn"
                onClick={togglePause}
                disabled={ended}
                aria-describedby={ended ? "control-reasons" : undefined}
                title={ended ? "Mission ended — restart to replay the same seed" : undefined}
              >
                <span className="btn__text">
                  <span className="btn__label">{pauseLabel}</span>
                  <span className="btn__sub">10 Hz clock</span>
                </span>
                <Keycap>P</Keycap>
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={primaryAction}
                disabled={guidance.primary.disabled}
                aria-describedby={guidance.primary.disabled ? "control-reasons" : undefined}
                title={
                  guidance.primary.reason ??
                  (rovStatus === "docked"
                    ? `Deploy the ROV — ${formatCredits(MISSION_COST)} credits, one deployment`
                    : RECOVER_WARNING)
                }
              >
                <span className="btn__text">
                  <span className="btn__label">{primaryTitle}</span>
                  <span className="btn__sub">{primarySub}</span>
                </span>
                <Keycap>F</Keycap>
              </button>
            </div>
          </div>

          <div className="control-group">
            <span className="control-label">Thrusters · WASD / arrows</span>
            <div className="speed-row">
              {SPEED_OPTIONS.map((option) => {
                const active = mission?.rov.speedMode === option.mode;
                return (
                  <button
                    key={option.mode}
                    type="button"
                    className={`btn btn--speed${active ? " is-active" : ""}`}
                    aria-pressed={active}
                    aria-describedby={
                      guidance.pilot.disabled ? "control-reasons" : undefined
                    }
                    onClick={() =>
                      dispatch({ type: "setSpeed", payload: { speed: option.payload } })
                    }
                    disabled={guidance.pilot.disabled}
                    title={
                      guidance.pilot.disabled
                        ? (guidance.pilot.reason ?? undefined)
                        : option.mode === "boost"
                          ? "Hold Shift to boost; release returns to Normal"
                          : option.mode === "eco"
                            ? "Select Eco speed (button only)"
                            : "Select Normal speed"
                    }
                  >
                    <span className="btn__label">{SPEED_LABELS[option.mode]}</span>
                    {option.mode === "boost" ? <Keycap>Shift</Keycap> : null}
                  </button>
                );
              })}
            </div>
            <p className="control-hint">
              Hold <Keycap>Shift</Keycap> to boost, release to return to Normal. Eco is selected
              here only.
            </p>
          </div>

          <div className="control-group">
            <span className="control-label">Tools</span>
            <div className="tool-grid">
              <button
                type="button"
                className="btn"
                onClick={() => dispatch({ type: "ping" })}
                disabled={guidance.ping.disabled}
                aria-describedby={guidance.ping.disabled ? "control-reasons" : undefined}
                title={guidance.ping.reason ?? "Reveal contacts within sonar range"}
              >
                <span className="btn__label">Sonar ping</span>
                <Keycap>Q</Keycap>
              </button>
              <button
                type="button"
                className={`btn${cameraOn ? " is-active" : ""}`}
                onClick={() => dispatch({ type: "toggleCamera" })}
                disabled={guidance.pilot.disabled}
                aria-describedby={guidance.pilot.disabled ? "control-reasons" : undefined}
                title={
                  guidance.pilot.reason ??
                  (cameraOn ? "Switch the camera light off" : "Switch the camera light on")
                }
              >
                <span className="btn__label">{cameraOn ? "Light off" : "Light on"}</span>
                <Keycap>E</Keycap>
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => dispatch({ type: "repair" })}
                disabled={guidance.pilot.disabled}
                aria-describedby={guidance.pilot.disabled ? "control-reasons" : undefined}
                title={guidance.pilot.reason ?? "Engage the repair arm on a diagnosed contact"}
              >
                <span className="btn__label">Repair arm</span>
                <Keycap>R</Keycap>
              </button>
              <button
                type="button"
                className="btn btn--danger"
                onClick={() => dispatch({ type: "abort" })}
                disabled={guidance.pilot.disabled}
                aria-describedby={guidance.pilot.disabled ? "control-reasons" : undefined}
                title={guidance.pilot.reason ?? "Abort the mission"}
              >
                <span className="btn__label">Abort</span>
                <Keycap>Esc</Keycap>
              </button>
            </div>
          </div>

          <p className="control-warning">
            <span className="control-warning__mark" aria-hidden="true">
              !
            </span>
            {RECOVER_WARNING}
          </p>

          {reasons.length > 0 ? (
            <div id="control-reasons" className="control-reasons">
              {reasons.map((reason) => (
                <p key={reason}>{reason}</p>
              ))}
            </div>
          ) : null}

          <div className="control-footer">
            <button
              type="button"
              className="btn btn--secondary btn--small"
              onClick={restart}
              title="Reset the mission with the same seed"
            >
              Restart mission
            </button>
            <span className="control-footer__note">
              {ended
                ? "Debrief is ready above."
                : started
                  ? "Clock is running."
                  : "Clock is paused."}
            </span>
          </div>

          {error ? (
            <p className="error" role="alert">
              {error}
            </p>
          ) : null}
        </section>

        <section className="hud" aria-label="Session status">
          <Stat
            icon="mission"
            label="Mission"
            value={mission ? MISSION_STATUS_LABELS[mission.status] : "No mission"}
            sub={mission ? `${metrics.clock} / ${mission.deadline} ticks` : undefined}
            tone={missionTone}
          />
          <Stat
            icon="rov"
            label="ROV"
            value={ROV_STATUS_LABELS[rovStatus]}
            sub={mission ? `Speed · ${SPEED_LABELS[mission.rov.speedMode]}` : undefined}
          />
          <Stat
            icon="battery"
            label="Battery"
            value={mission ? `${metrics.battery.toFixed(1)}%` : "—"}
            sub={mission ? "ROV reserve" : undefined}
            tone={batteryTone}
            percent={mission ? batteryPercent : undefined}
          />
          <Stat
            icon="score"
            label="Score"
            value={formatScore(score.total)}
            sub={ended ? "Final result" : "Provisional"}
            tone="accent"
          />
          <Stat
            icon="budget"
            label="Budget"
            value={mission ? `${formatCredits(metrics.budget)} cr` : "—"}
            sub={mission ? "Company budget" : undefined}
          />
          <Stat
            icon="reputation"
            label="Reputation"
            value={mission ? formatMetric(metrics.reputation) : "—"}
            sub={mission ? "Company standing" : undefined}
          />
        </section>

        <section className="panel score-panel" aria-label="Score breakdown">
          <div className="panel__head">
            <h2>Score breakdown</h2>
            <span className={ended ? "chip" : "chip chip--live"}>
              {ended ? "Final" : "Live · if ended now"}
            </span>
          </div>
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
                <dt>{ended ? "Penalty" : "Penalty (provisional)"}</dt>
                <dd>{formatScore(score.penalty)}</dd>
              </div>
              <div>
                <dt>{ended ? "Final score" : "Projected score"}</dt>
                <dd>{formatScore(score.total)}</dd>
              </div>
            </dl>
          ) : null}
          <p className="hint">
            A projection until the mission is frozen at recovery: final = clamped weighted base
            − penalty (DOMAIN_MODEL §9).
          </p>
        </section>

        <section className="panel resources-panel" aria-label="Live metrics">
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

        <section className="panel guide-panel" aria-label="How to play">
          <h2>How to play</h2>
          <ol className="howto">
            {HOW_TO_PLAY_STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="howto__index" aria-hidden="true">
                  {index + 1}
                </span>
                <div className="howto__body">
                  <div className="howto__head">
                    <strong>{step.title}</strong>
                    <span className="keycaps">
                      <Keycaps keys={step.keys} />
                    </span>
                  </div>
                  <p>{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
          <p className="hint">
            Deterministic simulation: the same seed and the same inputs replay the same dive.
            Append <code>?seed=NNN</code> to the URL to pick another seed.
          </p>
        </section>
      </div>
    </main>
  );
}
