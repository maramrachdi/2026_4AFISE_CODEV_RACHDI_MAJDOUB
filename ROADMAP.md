# Roadmap — OCEAN TECH

> This is a **roadmap**: the planned vertical slices, owners, issues and due dates. It is not a world
> map (the in-game map lives in `src/domain/world.ts`). One person owns one issue; the teammate only
> reviews. Feature PRs target `dev`.

| Milestone | Goal | Owner(s) | Issues | Due date | Status |
| --- | --- | --- | --- | --- | --- |
| M1-Conception | PRD, domain model, architecture, ADRs, constraints | Maram | #1–#13 | 2026-12-02 | Done |
| M2-Initialisation | Repo, Next shell, Canvas skeleton, CI, Docker, engine contract | Both | — | 2026-12-09 | Done |
| M3-Exploration | World, ROV, battery, tether, sonar, camera, typed snapshot | Maram, Aymane | #14–#18 (PR #19, #20) | 2026-12-16 | Done |
| M4-Intervention | Diagnosis, repair, mission outcome, repair HUD | Maram #22, Aymane #23 | #22, #23 | 2026-12-23 | In progress |
| M5-Gestion | Penalty, payout, reputation, budget, debrief, HUD counters | Both | to be split | 2026-12-30 | Planned |
| M6-Finalisation | Full suite, Docker, report, release PR `dev → main` | Both | to be split | 2027-01-06 | Planned |

## M4 detail

- **#22 — Maram (Domain & Documentation)**: diagnosis cone, repair rules, mission outcomes, typed
  snapshot, score weights, PRD/DOMAIN_MODEL/ADR 010. Branch `feat/22-m4-diagnosis-repair`,
  PR to `dev`, reviewed by @aymane-majdoub.
- **#23 — Aymane (UI & Infrastructure)**: `R` intent, repair button, contact badges/progress, tool and
  counters in the HUD, end screen from `snapshot.mission.status`. Branch
  `feat/23-m4-repair-hud`, PR to `dev`, reviewed by @maramrachdi.

Each milestone is released only after all its issues are merged into `dev`, CI is green (including the
Docker job) and both teammates approve a `dev → main` release PR. Issues are closed manually after
their PR merges because GitHub does not auto-close against `dev`.
