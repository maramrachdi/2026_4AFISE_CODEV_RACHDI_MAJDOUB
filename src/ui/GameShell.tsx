"use client";

import { useCallback, useState } from "react";
import {
  createEngine,
  sandboxRules,
  type DomainAction,
  type Engine,
  type SandboxState,
  type ScoreBreakdown,
  type SimulationSnapshot,
} from "@/domain";
import { GameCanvas } from "@/ui/game/GameCanvas";
import { useGameLoop } from "@/ui/game/useGameLoop";
import { useKeyboard } from "@/ui/game/useKeyboard";

const METRIC_LABELS: Record<string, string> = {
  backlog: "Backlog",
  capacity: "Capacity",
  budget: "Budget",
  quality: "Quality",
};

const SCORE_LABELS: Record<string, string> = {
  service: "Service level",
  finances: "Finances",
  quality: "Quality",
};

const PHASE_LABELS: Record<SimulationSnapshot["phase"], string> = {
  briefing: "Briefing",
  running: "Running",
  ended: "Ended",
};

interface ViewState {
  readonly snapshot: SimulationSnapshot;
  readonly score: ScoreBreakdown;
}

interface Session {
  readonly engine: Engine<SandboxState>;
  readonly view: ViewState;
}

function createSession(seed: number): Session {
  const engine = createEngine(sandboxRules, { seed });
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
  // The loop is armed by the player, not on mount: `briefing` is tick 0 and the
  // scaffold mission only lasts twelve ticks (ARCHITECTURE.md §5, §7).
  const [started, setStarted] = useState(false);

  const { engine, view } = session;
  const ended = view.snapshot.phase === "ended";

  const publish = useCallback(
    (snapshot: SimulationSnapshot) => {
      setSession({ engine, view: { snapshot, score: engine.score() } });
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
        let snapshot = engine.snapshot();
        for (let index = 0; index < ticks && snapshot.phase !== "ended"; index += 1) {
          snapshot = engine.tick();
        }
        publish(snapshot);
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

  const restart = useCallback(() => {
    setSession(createSession(seed));
    setStarted(false);
    setError(null);
  }, [seed]);

  useGameLoop({ enabled: started && !ended, onAdvance: advance });
  useKeyboard({ enabled: !ended, onIntent: dispatch, onTogglePause: togglePause, onRestart: restart });

  return (
    <main className="game">
      <header className="game__header">
        <p className="eyebrow">Scaffold scenario — assigned domain pending</p>
        <h1>Operations Desk</h1>
        <p className="lede">
          Keep the backlog under control, stay solvent, and protect quality. The engine is
          deterministic: the same seed and the same decisions always replay the same run.
        </p>
      </header>

      <GameCanvas snapshot={view.snapshot} />

      <section className="hud" aria-label="Session status">
        <div>
          <span className="hud__label">Phase</span>
          <strong>{PHASE_LABELS[view.snapshot.phase]}</strong>
        </div>
        <div>
          <span className="hud__label">Tick</span>
          <strong>
            {view.snapshot.tick} / {view.snapshot.maxTicks}
          </strong>
        </div>
        <div>
          <span className="hud__label">Score</span>
          <strong className="hud__score">{view.score.total.toFixed(1)}</strong>
        </div>
      </section>

      <section className="panel" aria-label="Live metrics">
        <h2>Metrics</h2>
        <ul className="metrics">
          {Object.entries(view.snapshot.metrics).map(([key, value]) => (
            <li key={key}>
              <span>{METRIC_LABELS[key] ?? key}</span>
              <strong>{formatMetric(value)}</strong>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel" aria-label="Controls">
        <h2>Decisions</h2>
        <div className="controls">
          <button type="button" onClick={togglePause} disabled={ended}>
            {ended ? "Mission ended" : started ? "Pause" : "Start mission"}
          </button>
          <button type="button" onClick={() => dispatch({ type: "hire" })} disabled={ended}>
            Hire (+1 capacity, −20 budget)
          </button>
          <button type="button" onClick={() => dispatch({ type: "layoff" })} disabled={ended}>
            Lay off (−1 capacity, +10 budget)
          </button>
          <button type="button" onClick={() => dispatch({ type: "invest-quality" })} disabled={ended}>
            Invest in quality (−15 budget)
          </button>
          <button type="button" className="secondary" onClick={restart}>
            Restart
          </button>
        </div>
        <p className="hint">
          {ended
            ? "Mission over — restart to replay the same seed."
            : "P starts or pauses the 10 Hz loop · H hire · L lay off · Q invest · R restart"}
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
          {view.score.components.map((component) => (
            <li key={component.key}>
              <span>
                {SCORE_LABELS[component.key] ?? component.key} · weight {component.weight}
              </span>
              <span>{component.value.toFixed(1)}</span>
            </li>
          ))}
        </ul>
        <p className="hint">
          Total = weighted average of clamped component values (see docs/DOMAIN_MODEL.md §7).
        </p>
      </section>
    </main>
  );
}
