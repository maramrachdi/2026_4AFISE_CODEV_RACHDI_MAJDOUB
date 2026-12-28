# OCEAN TECH — Roadmap

Living plan for `2026_4AFISE_CODEV` (deadline **Monday 28 December 2026, 23:59**). This file is the
source of truth for what shipped and what remains. It is expected to change as the team learns:
scope, slices and sequencing are not frozen when written here.

GitHub milestones are lightweight tracking buckets for the slices listed below. They can be renamed,
re-scoped or extended through a PR that edits this file (never recreate an existing milestone number
— see `.opencode/skills/milestone-kickoff/SKILL.md`).

Working rules live in `AGENTS.md`: one issue = one branch = one PR, one assignee per issue, domain
before UI, tests and docs updated in the same PR.

## Done

| Milestone | Outcome |
| --- | --- |
| `M1-Conception` | PRD, DOMAIN_MODEL, ARCHITECTURE, ADRs — rules, constraints, scoring, states |
| `M2-Initialisation` | Next.js shell, deterministic engine, 10 Hz loop, Canvas skeleton, CI + Docker |
| `M3-Exploration` | World model, ROV piloting, battery/hull lifecycle, sonar contacts, camera inspection, typed snapshot, playable Canvas + HUD (issues #14–#18, PRs #19 and #20) |
| `M4-Intervention` | Anomaly diagnosis, repair arm and mission outcome classification (issues #21–#26, PRs #27–#29) |
| `M5-Gestion` | Score penalties and frozen settlement, payout/net, company budget and reputation, wired HUD and mission debrief (issues #30–#31, PRs #32–#34, tag `v0.5.0`) |
| `M6-Finalisation` | Verification sweep and Docker/non-root evidence (#35, PR #42), gameplay clarity pass (#40, PR #41), 3-page French project report PDF with the clickable demo video URI + duration at the top (#36, PR #43), narrated 1 min 58 s demo video (#37), final release `v1.0.0` (#38) |

## Current state

**`v1.0.0` is the shipped MVP deliverable.** The single mission **M-01 « Inspection de câble »** is
playable end to end: pilot the ROV, inspect the 12 cable segments, diagnose and repair at least 3 of
the 4 hidden anomalies, then settle the debrief (score, payout, budget, reputation). The report is
`rapport/rapport-projet-OCEAN-TECH.pdf` (plus readable HTML source); the public demo video URI and
its measured duration are at the top of the report and in issue #37.

Scope is deliberately the MVP documented in `docs/PRD.md` and the report:

- one mission (`M-01`), one straight 12-segment cable, one dive, one deterministic seed per run;
- success at 3/4 repaired with a 10-point penalty per missed anomaly;
- no shop, upgrades or campaign — budget and reputation are company-level indicators prepared for
  future missions and improvements, not spendable in this MVP;
- no backend, accounts or save game; the simulation is client-side and deterministic.

## Post-MVP (not committed)

- Additional mission types (pipeline / offshore), extra ROVs, upgrades and shop — explicitly
  post-MVP (PRD §11).
- Art/sound polish, tutorial screens, localisation.
- Balance questions in PRD §14 (Q1–Q3) — decide with playtest evidence, not up front.

## Parking lot — process hardening (not committed)

- Branch protection on `main`/`dev` (requires repository admin rights).
- Labels and `CODEOWNERS` reflecting the review matrix.
- Coverage measurement in CI: the unused `test:coverage` script was removed during M6 because
  `@vitest/coverage-v8` was never a dependency; adding coverage needs a dependency decision (ADR)
  and a CI step.
- Automated issue-to-milestone audit (currently checked by hand at each milestone release).

## How to change this roadmap

1. Open an issue (one assignee) and a PR editing only this file (and pointers to it).
2. Agree in review; merge into `dev`.
3. Re-scope, rename or close GitHub milestones and issues so they match — cite the PR.
4. Never silently diverge: if a milestone's issues no longer match this file, fix one or the other
   in the same PR.
