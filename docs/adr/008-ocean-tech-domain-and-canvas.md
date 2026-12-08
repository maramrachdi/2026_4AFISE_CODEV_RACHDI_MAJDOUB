# ADR 008 — OCEAN TECH domain, Canvas 2D renderer, no backend

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Maram Rachdi, Aymane Majdoub
- **Supersedes:** [ADR 007](007-domain-neutral-scaffold.md)

## Context

The assigned domain is now confirmed: **OCEAN TECH**, a 2D top-down serious game about underwater
infrastructure maintenance with a teleoperated ROV. The team also confirmed the technical
constraints:

- Next.js is the exclusive frontend framework.
- The simulation must stay pure TypeScript in `src/domain/` and be covered by deterministic tests.
- Phaser, Python, FastAPI and SQLite are **not** used.
- The MVP has no backend and no persistence.

The remaining question is how to render a 2D map with a moving ROV, sonar radius, camera cone and
cable segments without introducing a game engine or moving state out of the domain.

## Decision

1. **Simulation:** pure TypeScript in `src/domain/`, fixed 10 Hz tick, seeded RNG at mission
   generation only. The domain owns ROV, mission, anomaly, cable and scoring state.
2. **Rendering:** an **HTML5 Canvas 2D** renderer in `src/ui/render/`, implemented as a pure
   `draw(ctx, snapshot)` function driven by `requestAnimationFrame`. The renderer never mutates state.
3. **HUD and controls:** React components in `src/ui/`, receiving snapshots and dispatching intents.
4. **No backend:** the game runs entirely in the browser; Docker serves the Next.js standalone build.

## Alternatives considered

1. **Phaser 3.** Mature 2D engine, but it would own the game loop and sprite state, duplicate the
   domain, complicate Next.js server rendering, and add a dependency the team explicitly dropped.
2. **SVG / DOM rendering.** Simple and accessible, but hundreds of per-frame DOM updates for the
   sonar ring, current zones and ROV make 60 fps fragile; Canvas is a better fit for a map.
3. **Python + FastAPI + SQLite backend.** Would duplicate the simulation in a second language, break
   the “pure TS domain tested in `tests/unit`” grading rule, and add deployment surface for no MVP
   benefit.
4. **CSS grid game board.** Fine for a turn-based board game, but poor for continuous ROV piloting
   and smooth sensor overlays.

## Consequences

- Positive: one source of truth for the simulation; the renderer is replaceable.
- Positive: no new runtime dependency; the image stays small and offline-capable.
- Positive: the whole domain can be tested in Node without a canvas.
- Negative: the team owns the render loop, input mapping and camera transform (≈200 lines).
- Negative: no built-in physics, particle system or asset pipeline; the MVP does not need them.
- Guardrail: `src/domain/**` must never import Canvas or React; review and CI enforce it.
- Guardrail: the renderer must never compute a game rule; it only maps snapshot values to pixels.
