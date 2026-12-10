# OCEAN TECH — `2026_4AFISE_CODEV`

2D top-down serious game about **underwater infrastructure maintenance**. You run a company that
operates a teleoperated ROV to inspect subsea cables, detect leaks and repair pipelines while
managing battery, mission time and budget.

Built with **Next.js 15 + React 19 + TypeScript**, a **pure deterministic simulation domain**, and an
**HTML5 Canvas 2D** renderer. No backend, no game engine dependency.

> Status: **M2-Initialisation** — the rules, the architecture, the Canvas 2D renderer and the fixed
> 10 Hz game loop with keyboard intents are in place (see `docs/adr/008`). The playable scenario is
> still an engine scaffold until M3 replaces it with the OCEAN TECH mission (see `docs/adr/007`).

## Quick start

```bash
npm ci
npm run dev          # http://localhost:3000 — needs a local checkout
npm run verify       # lint + type-check + tests
npm run build        # production build
npm start            # serve the build (use this on SMB/UNC checkouts)
docker compose up --build -d
```

`next dev` watches the whole project tree. On a network share or UNC path its watcher fails with
`Watchpack Error: UNKNOWN` and the dev server restarts itself, so build and serve instead — or keep
the checkout on a local disk.

## Documentation

| File | Content |
| --- | --- |
| `AGENTS.md` | Agent rules, commands, Git workflow, roles, Definition of Done |
| `docs/PRD.md` | Missions, controls, resources, scoring, MVP scope |
| `docs/DOMAIN_MODEL.md` | Entities, state machines, tick pipeline, constraints, formulas |
| `docs/ARCHITECTURE.md` | Domain/UI/Canvas layering, tick model, testing, deployment |
| `docs/adr/` | Architectural Decision Records |
| `.opencode/skills/` | `pr-review`, `domain-feature`, `milestone-kickoff`, `milestone-release` |

## Repository layout

```text
src/domain/    pure TypeScript simulation (no React, no Canvas, no I/O)
src/ui/        React HUD, input, Canvas renderer
src/app/       thin Next.js App Router shell
tests/         deterministic unit and integration tests
docs/          PRD, domain model, architecture, ADRs
rapport/       course report sources
```

## Team

| Person | Role |
| --- | --- |
| Maram Rachdi | Domain & Documentation |
| Aymane Majdoub | UI & Infrastructure |

Both review each other's PRs. `main` is release-only; all work flows through `dev`.

## Contributing

Work only on an assigned issue, branch from `origin/dev` as `<type>/<issue-id>-<slug>`, open a PR
against `dev`, and wait for the other teammate's review. Never commit to `main` or `dev`.
