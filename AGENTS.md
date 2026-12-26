# AGENTS.md — OCEAN TECH (`2026_4AFISE_CODEV`)

Single source of agent instructions. **OpenCode only.**
Forbidden anywhere in this repo: `CLAUDE.md`, `.claude/`, `.cursor/`, `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`, `GEMINI.md`, `.gemini/`, `.aider*`, `.roo/`, `.continue/`. CI fails if any exist.

## 1. Project

**OCEAN TECH** — a 2D top-down serious game about underwater infrastructure maintenance. The player runs a company that operates a teleoperated ROV to inspect subsea cables, detect leaks and repair pipelines while managing battery, mission time and budget.

- Course: `2026_4AFISE_CODEV` — Human–AI Co-development.
- Frontend framework: **Next.js (App Router) + React + TypeScript** — exclusive.
- Rendering: **HTML5 Canvas 2D** + React HUD. No Phaser, no game engine dependency.
- Backend: **none**. The simulation runs client-side and is fully deterministic.
- Team: **Maram Rachdi** and **Aymane Majdoub** (see §8).

Current status: **M3-Exploration**. The M-01 cable mission in `src/domain/scenarios/cableMission.ts` runs through the engine, Canvas renderer and HUD; diagnosis and repair arrive in M4 (see ADR 007, ADR 008 and ADR 009).

## 2. Stack (locked)

| Layer | Choice |
| --- | --- |
| UI | Next.js 15 App Router, React 19, TypeScript `strict` |
| Rendering | Canvas 2D, `requestAnimationFrame`, no rendering library |
| Domain | Pure TypeScript in `src/domain/`, zero framework imports |
| Tests | Vitest (`tests/unit`, `tests/integration`) |
| Lint / types | ESLint (`next/core-web-vitals`) + `tsc --noEmit` |
| Packaging | Multi-stage Docker, Next `standalone` output, non-root user |

Do not add Phaser, Python, FastAPI, SQLite or any backend to the MVP. A dependency change requires an ADR and team approval.

## 3. Commands (repo root)

```bash
npm ci                 # reproducible install (requires package-lock.json)
npm run dev            # http://localhost:3000
npm run build          # production build
npm run start          # serve the production build
npm run lint           # ESLint, zero warnings allowed
npm run typecheck      # tsc --noEmit
npm test               # vitest run (unit + integration)
npm run test:watch     # vitest watch
npm run verify         # lint && typecheck && test — run before every push
docker compose build   # must succeed before any PR is approved
docker compose up --build -d
docker compose down
```

## 4. Layout

```text
src/domain/        pure simulation: ROV, missions, sensors, scoring
src/domain/scenarios/  mission definitions (M-01 cable mission)
src/ui/            React HUD, input wiring, Canvas renderer
src/app/           thin Next.js routing shell only
tests/unit/        deterministic domain tests (one file per module)
tests/integration/ multi-tick / full-mission tests
docs/              PRD, DOMAIN_MODEL, ARCHITECTURE, adr/
ROADMAP.md         living plan: done, next slices, parking lot
.opencode/skills/  repeatable OpenCode workflows
rapport/           course report sources
```

## 5. Architecture rules

- `src/domain/` must stay framework-agnostic: no `react`, `next`, DOM globals, `canvas`, `fetch`, `Date.now()`, `Math.random()`, `localStorage`.
- All randomness comes from the injected `RandomSource`; all time comes from the integer `tick`. Same seed + same inputs ⇒ same outcome.
- The domain owns **all** state: ROV position, battery, hull, anomalies, mission status, score. The Canvas renderer only draws a snapshot.
- The domain runs at a fixed **10 Hz** tick; the renderer may draw at 60 fps but never mutates state.
- Scoring, constraints and state transitions live **only** in `src/domain/`. The UI never re-implements a rule.
- Any new domain rule ⇒ update `docs/DOMAIN_MODEL.md` **and** add a unit test in the same PR.
- No dead code, unused assets, or speculative abstractions. MVP only.

## 6. Security constraints

- Never commit secrets, tokens, `.env`, or player data. `.env*` is git-ignored except `.env.example`.
- No `eval`, `new Function`, `dangerouslySetInnerHTML`, or remote script loading.
- No network calls from the domain layer; the game runs offline.
- Docker image runs as a non-root user; no build secrets baked into layers.
- Keep dependencies minimal; adding one requires justification in the PR.

## 7. Git workflow — three tiers (`main` ← `dev` ← `feat/*`)

```bash
git fetch origin dev
git switch -c feat/12-rov-movement origin/dev   # <type>/<issue-id>-<short-slug>
# ... work, commit ...
git push -u origin feat/12-rov-movement
```

- **Never** commit or push directly to `main` or `dev`.
- **Never** branch from `main`; always branch from `origin/dev`.
- **Never** open a feature/fix PR against `main`. Feature and fix PRs target `dev` only.
- `dev` → `main` only through a Milestone Release PR after every milestone issue is merged, the Docker build is verified, and both teammates approve.
- Branch types: `feat`, `fix`, `test`, `docs`, `refactor`, `chore`.
- Rebase/merge `origin/dev` into your branch when it drifts; never force-push `main` or `dev`.

## 8. Team roles and review matrix

A role is **ownership + review responsibility**, not a job title. Every PR has exactly one author and one non-author reviewer.

| Person | Role | Owns | Reviews |
| --- | --- | --- | --- |
| Maram Rachdi | Domain & Documentation | `docs/PRD.md`, `docs/DOMAIN_MODEL.md`, `src/domain/**`, `tests/unit/**`, `rapport/**` | Aymane's UI/infra PRs |
| Aymane Majdoub | UI & Infrastructure | `src/app/**`, `src/ui/**`, Canvas renderer, `Dockerfile`, `.github/**` | Maram's domain PRs |

Both: milestone release PRs, final Docker validation, report review. **Never self-merge.**

## 9. Milestones and issues

`ROADMAP.md` is the **living plan** and the source of truth for what comes next; update it in a PR
when scope or sequencing changes. GitHub milestones are lightweight tracking buckets for the slices
listed there — they can be renamed or re-scoped through a roadmap PR (never recreate an existing
milestone number; see the kickoff skill). The course's six vertical slices gave the initial split:

| Milestone | Initial goal |
| --- | --- |
| `M1-Conception` | Rules, missions, entities, constraints, scoring, ADRs |
| `M2-Initialisation` | Repo, Next shell, Canvas skeleton, CI, Docker, engine |
| `M3-Exploration` | 2D map, ROV piloting, battery, sonar, camera |
| `M4-Intervention` | Anomaly detection/diagnosis, repair arm, mission states |
| `M5-Gestion` | Budget, time, scoring, mission flow, HUD |
| `M6-Finalisation` | Tests, Docker verification, report, release |

- No code without an assigned issue that states acceptance criteria.
- Start every milestone with `.opencode/skills/milestone-kickoff/SKILL.md`: audit the milestone, split
  it into vertical slices, and create the assigned issues before writing any code.
- **One issue = one branch = one PR** (enforced from M4 onward): never bundle several issues in one
  PR, and never assign two people to the same issue — one assignee owns the work, the teammate only
  reviews. (M3's bundled `feat/14-17-m3-domain` PR is a documented one-off exception.)
- Before non-trivial work, post a step-by-step plan as an issue comment and tick the checkboxes.
- Link the issue in every PR body with `Closes #<id>`. Merging into `dev` does **not** auto-close it —
  auto-close only fires on the default branch — so close the issue manually and cite the approval.

## 10. Commits

Conventional Commits, small and atomic:

```text
feat(domain): add ROV battery drain
fix(scoring): clamp negative efficiency
test(sonar): cover detection radius boundary
docs(adr): record Canvas renderer decision
chore(ci): cache npm downloads
```

## 11. Tests and anti-cheating

- `fix/*` branches start with a regression test that fails on the current code, then the fix.
- **Never** delete, comment out, `.skip`, `.todo`, or weaken an assertion to make CI pass. Fix the implementation.
- A test may change only when `docs/PRD.md` or `docs/DOMAIN_MODEL.md` changed in the same PR — say so in the PR body.
- Unit tests must be deterministic: fixed seeds, no clock, no network, no filesystem.

## 12. Definition of Done

- [ ] Issue acceptance criteria met and linked (`Closes #id`)
- [ ] `npm run verify` green locally
- [ ] New/changed domain behavior covered by deterministic tests
- [ ] `docs/PRD.md` / `docs/DOMAIN_MODEL.md` / ADR updated when behavior or decisions changed
- [ ] `docker compose build` succeeds
- [ ] PR targets `dev`, reviewed and approved by the other teammate — never self-merged
