"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createEngine,
  sandboxRules,
  type Engine,
  type SandboxState,
  type ScoreBreakdown,
  type SimulationSnapshot,
} from "@/domain";
import { GameCanvas } from "@/ui/game/GameCanvas";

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

export function GameShell({ seed }: { seed: number }) {
  const [session, setSession] = useState<Session>(() => createSession(seed));
  const [error, setError] = useState<string | null>(null);

  const { engine, view } = session;
  const ended = view.snapshot.phase === "ended";

  const run = useCallback(
    (command: (current: Engine<SandboxState>) => SimulationSnapshot) => {
      try {
        const snapshot = command(engine);
        setSession({ engine, view: { snapshot, score: engine.score() } });
        setError(null);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Unexpected simulation error");
      }
    },
    [engine],
  );

  const restart = useCallback(() => {
    setSession(createSession(seed));
    setError(null);
  }, [seed]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) {
        return;
      }
      if (event.key.toLowerCase() === "r") {
        restart();
        return;
      }
      if (ended) {
        return;
      }
      switch (event.key.toLowerCase()) {
        case " ":
          event.preventDefault();
          run((current) => current.tick());
          break;
        case "h":
          run((current) => current.dispatch({ type: "hire" }));
          break;
        case "l":
          run((current) => current.dispatch({ type: "layoff" }));
          break;
        case "q":
          run((current) => current.dispatch({ type: "invest-quality" }));
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [ended, restart, run]);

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
          <button type="button" onClick={() => run((current) => current.tick())} disabled={ended}>
            Advance tick
          </button>
          <button type="button" onClick={() => run((current) => current.dispatch({ type: "hire" }))} disabled={ended}>
            Hire (+1 capacity, −20 budget)
          </button>
          <button type="button" onClick={() => run((current) => current.dispatch({ type: "layoff" }))} disabled={ended}>
            Lay off (−1 capacity, +10 budget)
          </button>
          <button
            type="button"
            onClick={() => run((current) => current.dispatch({ type: "invest-quality" }))}
            disabled={ended}
          >
            Invest in quality (−15 budget)
          </button>
          <button type="button" className="secondary" onClick={restart}>
            Restart
          </button>
        </div>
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
