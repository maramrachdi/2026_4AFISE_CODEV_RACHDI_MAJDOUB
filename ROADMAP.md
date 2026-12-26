# OCEAN TECH — Roadmap

Living plan for `2026_4AFISE_CODEV` (deadline **Monday 28 December 2026, 23:59**). This file is the
source of truth for **what comes next and in which order**. It is expected to change as the team
learns: scope, slices and sequencing are not frozen when written here.

GitHub milestones are only lightweight tracking buckets for the slices listed below. They can be
renamed, re-scoped or extended through a PR that edits this file (never recreate an existing
milestone number — see `.opencode/skills/milestone-kickoff/SKILL.md`).

Working rules live in `AGENTS.md`: one issue = one branch = one PR, one assignee per issue, domain
before UI, tests and docs updated in the same PR.

## Done

| Milestone | Outcome |
| --- | --- |
| `M1-Conception` | PRD, DOMAIN_MODEL, ARCHITECTURE, ADRs — rules, constraints, scoring, states |
| `M2-Initialisation` | Next.js shell, deterministic engine, 10 Hz loop, Canvas skeleton, CI + Docker |
| `M3-Exploration` | World model, ROV piloting, battery/hull lifecycle, sonar contacts, camera inspection, typed snapshot, playable Canvas + HUD (issues #14–#18, PRs #19 and #20) |

M3 is the first playable version: pilot the ROV, inspect the 12 cable segments, ping for contacts
and recover before the 600-tick deadline. Diagnosis, repair, mission outcome and economy are not in
yet — they are the next milestones.

## Now — `M4-Intervention`

Goal: complete the M-01 loop — contacts become **diagnosed** anomalies, the **repair arm** fixes
them, and the mission ends with a documented **outcome**.

| Issue | Owner | Side | State |
| --- | --- | --- | --- |
| #22 Diagnose anomalies, repair with the arm and classify outcomes | Maram | Domain & docs | in progress |
| #23 Wire repair controls and render diagnosis/repair/outcome | Aymane | UI & infra | blocked by #22 (domain first) |
| #21 Living `ROADMAP.md` and flexible milestones | Aymane | Docs & process | this PR |

Scope guard: penalty, payout, reputation and budget stay in M5. Both #22 and #23 are single-issue
PRs (`Closes #<id>`).

## Next — `M5-Gestion` (to be split at kickoff)

Goal: wire the economy and mission flow end to end. Current thinking, deliberately flexible:

- score penalty (`10 × missed + 0.5 × hull damage + aborted 15`) and payout/net;
- budget (starts at 12,000 credits, operating cost 800 per mission, C10) and reputation delta;
- mission result screen with payout/net/reputation, HUD budget/reputation fields;
- mission-flow polish (onboarding/hints, result feedback) if time allows.

Non-goals: second mission type, shop/upgrades, accounts or persistence (PRD §11).

## Then — `M6-Finalisation`

Goal: ship the course deliverable.

- full test/verification sweep, Docker validation (CI + non-root check), performance smoke;
- report `/rapport/` — 2–3 page PDF + 90–120 s narrated video with the URI at the top;
- release PR `dev → main`, tags/releases, close milestones, final Docker check on `main`;
- process hardening if time allows: branch protection (needs repo admin), labels, CODEOWNERS,
  coverage dependency (currently `test:coverage` is declared without `@vitest/coverage-v8`).

## Parking lot (not committed — may be cut)

- Pipeline / offshore missions, extra ROVs, upgrades, shop — explicitly post-MVP (PRD §11).
- Art/sound polish, tutorial screens, localisation.
- Balance questions in PRD §14 (Q1–Q3) — decide with playtest evidence, not up front.

## How to change this roadmap

1. Open an issue (one assignee) and a PR editing only this file (and pointers to it).
2. Agree in review; merge into `dev`.
3. Re-scope, rename or close GitHub milestones and issues so they match — cite the PR.
4. Never silently diverge: if a milestone's issues no longer match this file, fix one or the other
   in the same PR.
