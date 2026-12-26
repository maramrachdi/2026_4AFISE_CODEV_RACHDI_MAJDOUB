# Architecture — OCEAN TECH

| Field | Value |
| --- | --- |
| Status | M1-Conception — ready for review |
| Version | 1.0.0 |
| Owner | Aymane Majdoub |
| Last updated | 2026-12-02 |
| Related ADRs | 001–008 |

## 1. Goals

1. **Domain first.** Every simulation rule lives in pure TypeScript and is testable without a browser.
2. **Deterministic.** Same seed + same ordered intents ⇒ same snapshots and score.
3. **Thin renderer.** Canvas draws snapshots; it never owns state or rules.
4. **Deployable.** One Docker image, one service, no backend, no database.
5. **Replaceable scenario.** Adding pipeline or offshore missions must not touch the engine.

Non-goals: backend API, persistence, multiplayer, asset pipeline, 3D.

## 2. Layering

```text
┌──────────────────────────────────────────────────────────────┐
│ src/app/    Next.js routing shell (layout, page, globals.css)│  framework-aware
├──────────────────────────────────────────────────────────────┤
│ src/ui/     React HUD, input intents, Canvas 2D renderer     │  framework-aware
├──────────────────────────────────────────────────────────────┤
│ src/domain/ ROV, mission, sensors, repair, scoring, engine   │  framework-free
└──────────────────────────────────────────────────────────────┘
```

**Dependency rule:** arrows point downward only.

- `src/domain/**` imports only from `src/domain/**` and standard TypeScript built-ins.
  Forbidden: `react`, `react-dom`, `next`, DOM globals, `canvas`, `fetch`, `Date.now`,
  `Math.random`, `fs`.
- `src/ui/**` imports `src/domain` and React. It may use Canvas, keyboard and `requestAnimationFrame`.
- `src/app/**` only composes pages and imports `src/ui`.

`src/app` exists because Next.js hard-codes the App Router at `app/` or `src/app/`. It stays a
three-file shell (see ADR 001).

## 3. Folder map

```text
src/
├── app/
│   ├── layout.tsx            root layout + metadata
│   ├── page.tsx              composes <GameShell />
│   └── globals.css           presentation only
├── ui/
│   ├── GameShell.tsx         session state, HUD, controls, error surface
│   ├── game/
│   │   ├── GameCanvas.tsx    canvas element + render loop
│   │   ├── useGameLoop.ts    10 Hz tick accumulator
│   │   └── useKeyboard.ts    keys → domain intents
│   └── render/
│       └── renderScene.ts    pure draw(ctx, snapshot) function
└── domain/
    ├── index.ts              public domain API
    ├── types.ts              DomainRules, Engine, Snapshot, Score
    ├── engine.ts             tick counter, lifecycle guards, RNG ownership
    ├── random.ts             seeded Mulberry32
    ├── scoring.ts            clamp + weighted score
    ├── errors.ts             DomainError
    ├── snapshot.ts           UI-safe mission projections (M3)
    ├── world.ts              map, depth, cable, currents, structures (M3)
    └── scenarios/
        └── cableMission.ts   M-01 OCEAN TECH scenario (M3)
```

The `game/` and `render/` folders are created in M2. `GameShell` runs the M-01 mission through
`createCableMission(seed)`; the temporary M2 sandbox scaffold was removed in the M3 UI slice (#18).

## 4. Domain contracts

```ts
interface DomainRules<S> {
  id: string;
  maxTicks: number;
  createInitialState(): S;
  applyAction(state: S, action: DomainAction): S;   // pure
  step(state: S, context: TickContext): S;          // pure
  isFinished(state: S): boolean;
  toSnapshot(state: S): SimulationSnapshot;         // UI-safe projection
  score(state: S): ScoreBreakdown;
}

interface Engine<S> {
  snapshot(): SimulationSnapshot;
  score(): ScoreBreakdown;
  dispatch(action: DomainAction): SimulationSnapshot;
  tick(): SimulationSnapshot;
}
```

`Engine` owns the only mutable variables: `state`, `tick`, `finished`, and the RNG closure.
`SimulationSnapshot` is generic in its metrics (`SimulationSnapshot<M>`, defaulting to
`Record<string, number>`) and carries an optional typed `mission` payload (ROV, cable, currents, vessel,
contacts). `metrics` stays the flat HUD projection; `mission` is the world the renderer draws. The
`DomainRules` and `Engine` signatures keep their shape, so existing scenarios compile unchanged
(see ADR 009). `MissionSnapshot` lives in `src/domain/snapshot.ts`. Its `contacts` union is
position-only while `detected`; a `diagnosed` contact carries type, severity and repair progress, and
a `repaired` contact carries type and severity. Hidden anomalies are never projected.

## 5. Tick model and game loop

- The domain advances in **fixed 100 ms steps** (10 Hz). Rendering is decoupled and may run at 60 fps.
- `useGameLoop` accumulates elapsed time from `requestAnimationFrame`, calls `engine.tick()` for each
  complete 100 ms step (max 5 catch-up ticks per frame), and publishes the latest snapshot to React.
- Keyboard input is converted to **intents** (`move`, `setSpeed`, `ping`, `toggleCamera`, `repair`,
  `recover`, `abort`) and applied before the next tick. Key events never reach the domain.
- The tab being hidden pauses the accumulator, so returning to the tab does not fast-forward the run.
- There is no wall-clock value inside the domain: `tick` is the only time.

## 6. Canvas renderer

```ts
type RenderScene = (ctx: CanvasRenderingContext2D, snapshot: MissionSnapshot) => void;
```

- Canvas is 960 × 576 logical pixels (40 × 24 tiles at 24 px), scaled with CSS and
  `devicePixelRatio` for sharpness.
- Draw order: seabed depth bands → current zones → cable segments → vessel → contacts (detected,
  diagnosed, repaired) → ROV → sonar ring → camera cone → mission overlays.
- Hidden anomalies are never drawn; the renderer cannot leak information the player has not earned.
  A `detected` contact is drawn with its id only; type/severity badges and the repair-progress bar
  read the typed `contacts` union from the snapshot.
- The renderer is a pure function of the snapshot. It has no timers, no state, and no game rules.
- The React HUD (battery, hull, tool, tether, clock, counts, score) is separate from the canvas.

## 7. State management

- No global store, no context, no external state library.
- `GameShell` holds one session: the engine instance, the latest snapshot and the latest score.
- The Canvas component receives the snapshot as a prop and redraws on change.
- `Restart` creates a fresh engine with the same seed; a new mission uses a new seed.
- The domain is the single source of truth; the HUD formats values but never derives them.

## 8. Error handling

| Source | Handling |
| --- | --- |
| Invalid intent (range, tool, diagnosis) | `DomainError` → inline alert, state unchanged |
| Tick after mission end | `DomainError` → controls disabled, alert as defence in depth |
| Score invariant broken | `DomainError` → alert (programming error) |
| Canvas context unavailable | Renderer returns early; HUD still works |
| React render error | Next.js error boundary |

## 9. Testing strategy

| Level | Location | Scope | Speed |
| --- | --- | --- | --- |
| Unit | `tests/unit/` | RNG, scoring, engine guards, ROV, movement, sonar, camera, repair, mission | ms |
| Integration | `tests/integration/` | Full M-01 mission, determinism, terminal states, invariants | ms |
| Build | CI | `next build`, `docker compose build` | minutes |

Rules:

- Tests import only `src/domain` (no React, no Canvas, no Next).
- Fixed seeds, no clock, no network, no filesystem.
- One test file per domain module; every constraint C1–C12 has a named test.
- The renderer is validated manually in M2/M6; no brittle pixel tests in the MVP.

## 10. Build and deployment

```text
npm ci → next build (standalone) → node server.js in a non-root container
```

- `next.config.mjs` sets `output: "standalone"`.
- `Dockerfile` is multi-stage (`deps` → `builder` → `runner`); the runner uses `node:20-alpine`,
  a dedicated `nextjs` user and `HOSTNAME=0.0.0.0`.
- `docker-compose.yml` exposes `3000:3000` and healthchecks `/`.
- No environment variables are required; `.env*` stays git-ignored.

## 11. CI gates

Every PR targeting `dev` or `main`:

1. **Harness guard** — no forbidden AI-harness file.
2. **Install** — `npm ci` from the committed lockfile.
3. **Lint** — zero warnings.
4. **Type-check** — `tsc --noEmit`.
5. **Tests** — unit + integration.
6. **Build** — `next build`.
7. **Docker** — `docker compose build`.

Branch protection on `dev` and `main` requires the CI check and one teammate approval.

## 12. ADR index

| ADR | Decision |
| --- | --- |
| [001](adr/001-nextjs-app-router-shell.md) | Next.js App Router with a thin `src/app` shell |
| [002](adr/002-pure-domain-engine.md) | Pure domain engine behind a `DomainRules` contract |
| [003](adr/003-deterministic-seeded-rng.md) | Seeded Mulberry32 for reproducible runs |
| [004](adr/004-vitest-and-eslint-toolchain.md) | Vitest + ESLint + strict TypeScript |
| [005](adr/005-multi-stage-docker-standalone.md) | Multi-stage Docker with standalone output |
| [006](adr/006-three-tier-branching.md) | `main` ← `dev` ← short-lived feature branches |
| [007](adr/007-domain-neutral-scaffold.md) | Temporary scaffold while the domain was pending (superseded) |
| [008](adr/008-ocean-tech-domain-and-canvas.md) | OCEAN TECH domain, Canvas 2D renderer, no backend |
| [009](adr/009-typed-mission-snapshot.md) | Typed mission snapshot without breaking the engine contract |
| [010](adr/010-m4-intervention.md) | Repair intent, anti-leak contact payload and mission outcome classification |
