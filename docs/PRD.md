# Product Requirements Document — OCEAN TECH

| Field | Value |
| --- | --- |
| Course | `2026_4AFISE_CODEV` — Human–AI Co-development |
| Status | M4-Intervention — domain slice implemented, UI wiring pending |
| Version | 1.1.0 |
| Owner | Maram Rachdi (Domain & Documentation) |
| Last updated | 2026-12-17 |
| Related | `docs/DOMAIN_MODEL.md`, `docs/ARCHITECTURE.md`, `docs/adr/` |

## 1. Vision

**OCEAN TECH** is a 2D top-down simulation and management game. The player runs a small company
specialised in underwater maintenance and operates a teleoperated ROV (remotely operated vehicle)
from a support vessel.

The player must inspect subsea assets, find anomalies before they become failures, diagnose them with
the camera, repair them with the robotic arm, and return to the surface — all while battery, mission
time, tether length and budget run out.

The game teaches a real operational trade-off: **thorough inspection costs battery and time, while
rushing increases the risk of missed faults and lost equipment.** Domain fidelity comes before visual
complexity.

## 2. Learning objectives

By the end of a session the player can:

1. Describe the entities and flows of an underwater inspection mission (vessel, ROV, asset, anomaly).
2. Explain how sonar, camera and repair range constrain what can be found and fixed.
3. Arbitrate between coverage, speed, battery and budget.
4. Justify a score with the documented formulas rather than intuition.

## 3. Player role and session

| Item | Target |
| --- | --- |
| Role | Operations manager of the maintenance company |
| Session | One mission, 5–10 minutes |
| View | Fixed 2D top-down map, no camera rotation |
| Input | Keyboard + on-screen buttons |
| Persistence | None — no account, no backend, no database |
| Failure | Explicit end screen with cause and score breakdown |

## 4. Core loop

```text
read mission brief → deploy ROV → explore with sonar → inspect with camera
        ↑                                                        │
        └──── manage battery/time/budget ← repair or abort ←─────┘
```

1. **Brief** — mission type, map, deadline, reward, operating cost.
2. **Deploy** — the ROV leaves the vessel; the tether and battery start counting.
3. **Explore** — move, ping sonar to reveal contacts, use the camera to identify anomalies.
4. **Intervene** — repair diagnosed anomalies within arm range, or abort and recover.
5. **Debrief** — score breakdown, payout, reputation change, budget update.

## 5. Missions

### M-01 — Cable inspection (MVP)

A subsea communication cable runs across the map. Twelve cable segments must be inspected. Four
anomalies (corrosion, cracks, abrasion) are hidden along the cable with severity 1–3.

- Objective: inspect the cable, detect and diagnose anomalies, repair as many as possible.
- Deadline: 600 ticks (60 s at 10 Hz).
- Reward: 5 000 credits; operating cost: 800 credits.
- Success: at least 75 % of anomalies repaired (3 of 4) **and** ROV recovered.

### M-02 — Pipeline repair (post-MVP)

A pipeline leaks in one or more places. The player must locate the leak, diagnose its severity and
apply a repair patch before the pressure loss becomes critical. Adds a pressure timer and patch
inventory.

### M-03 — Offshore structure inspection (post-MVP)

An offshore platform jacket must be inspected at several points (legs, braces, joints). Adds
inspection waypoints and a corrosion map instead of a single linear asset.

Only M-01 is in the MVP. M-02 and M-03 are documented to keep the domain model honest and to guide
the stretch goals in M6.

## 6. Controls

| Action | Keyboard | On-screen | Notes |
| --- | --- | --- | --- |
| Move ROV | `WASD` / arrow keys | D-pad | 8 directions, camera-relative to the map |
| Speed mode | `Shift` (hold) | Boost toggle | Eco / normal / boost |
| Sonar ping | `Q` | Sonar button | Radius 6 tiles, 2 % battery, 20-tick cooldown |
| Camera / light | `E` | Camera toggle | 90° cone, 2.5 tiles, 0.2 % battery/tick |
| Repair | `R` | Repair button | Requires diagnosis, range 1 tile |
| Deploy / recover | `F` | Deploy button | Only next to the vessel |
| Abort mission | `Esc` | Abort button | Ends the mission with a penalty |
| Pause | `P` | Pause button | UI-only; the domain does not advance |

The domain receives **intents** (`move`, `setSpeed`, `ping`, `toggleCamera`, `repair`, `deploy`,
`recover`, `abort`), never raw key events.

## 7. Resources and HUD

| Resource | Range | Starts at | Consumed by |
| --- | --- | --- | --- |
| Battery | 0–100 % | 100 | Idle 0.05/tick, movement 0.2–0.9/tick, sonar 2/ping, light 0.2/tick, repair 0.8/tick |
| Hull integrity | 0–100 % | 100 | Collisions with structures/seafloor (−10) |
| Tool durability | 0–100 | 100 | Repair: 5 × severity |
| Tether | 0–30 tiles | 30 | Distance from the vessel |
| Mission clock | 0–600 ticks | 0 | +1 per tick |
| Budget | ≥ 0 credits | 12 000 | Mission operating cost, repairs between missions |
| Reputation | 0–100 | 50 | Score delta after each mission |

The HUD always shows battery, hull, tool, tether, clock, budget, detected/diagnosed/repaired counts
and the live score. Values are read from a domain snapshot; the HUD never recomputes a formula.

## 8. Interaction mechanics

### 8.1 Deployment and recovery

- The ROV starts `docked` at the vessel (tile `2,12`).
- `deploy` accepts the mission, debits the 800-credit operating cost (C10: refused when
  budget < 800), moves the ROV to `deployed` at the vessel tile, and starts the clock.
- `recover` is only valid within 1 tile of the vessel and ends the mission.
- Battery reaching 0 or hull reaching 0 away from the vessel loses the ROV.

### 8.2 Movement and environment

- Normal speed 2.0 tiles/s; eco 1.0; boost 3.5. Movement is applied on each 10 Hz tick.
- Current zones add a drift vector (0.05–0.15 tiles/tick) before the player's movement.
- The tether blocks movement that would exceed 30 tiles from the vessel.
- Depth zones deeper than the ROV rating (220 m) are impassable.

### 8.3 Sonar and camera

- A sonar ping reveals **contacts** (position only) within 6 tiles and costs 2 % battery.
- The camera cone (90°, 2.5 tiles) identifies an anomaly after 3 consecutive ticks in range.
- Detection and diagnosis are separate states: a contact can be known but not identified.
- Camera and light must be on to inspect cable segments (5 consecutive ticks within 2 tiles).

### 8.4 Repair

- Repair requires: anomaly `diagnosed`, ROV within 1 tile, tool durability ≥ 5 × severity.
- Repair takes `10 × severity` ticks and drains 0.8 % battery/tick.
- On completion the anomaly becomes `repaired`; the arm cannot start a second repair in the same tick.
- An aborted repair keeps its progress only if the ROV stays within range; leaving range resets it.

## 9. Scoring

```text
coverage   = inspectedSegments / totalSegments
detection  = detectedAnomalies / totalAnomalies
diagnosis  = diagnosedAnomalies / totalAnomalies
repair     = repairedAnomalies / totalAnomalies
efficiency = clamp(1 − 0.5·(batteryUsed/100) − 0.5·(ticksUsed/deadline), 0, 1)

base    = 100 × (0.30·coverage + 0.25·detection + 0.20·diagnosis + 0.15·repair + 0.10·efficiency)
penalty = 10·missedAnomalies + 0.5·hullDamage + (aborted ? 15 : 0)
score   = clamp(base − penalty, 0, 100), rounded to 2 decimals

payout  = round(reward × score / 100), except 0 when failed
net     = payout − operatingCost
reputationDelta = clamp(round((score − 50) / 10), −5, +5), except −5 when failed
```

`missedAnomalies = totalAnomalies − repairedAnomalies`: every unrepaired anomaly is
penalised, including ones never revealed by sonar. It is a **count only** — hidden
anomalies are never listed in the snapshot or debrief. `hullDamage` is the number
of hull points actually lost to structure collisions (`0..100`). Operating cost
(800 credits) is debited when the mission is accepted (`deploy`, constraint C10);
payout is credited once at the terminal tick.

Worked example (4 anomalies, 12 segments):

```text
coverage = 0.80, detection = 1.00, diagnosis = 0.75, repair = 0.50
batteryUsed = 60 %, ticksUsed = 480 / 600
efficiency = 1 − 0.5×0.60 − 0.5×0.80 = 0.30

base    = 100 × (0.30×0.80 + 0.25×1.00 + 0.20×0.75 + 0.15×0.50 + 0.10×0.30)
        = 24 + 25 + 15 + 7.5 + 3 = 74.50
penalty = 10×2 missed + 0.5×10 hull damage = 25.00
score   = 49.50
payout  = round(5000 × 0.495) = 2475
net     = 2475 − 800 = +1675 credits
reputationDelta = round((49.50 − 50) / 10) = 0
```

Note: the original §9 example combined `repair = 0.50` (2 of 4 repaired) with
`0 missed`; that was internally inconsistent with `missedAnomalies = 4 − repaired`
and has been corrected here (ADR 011).

## 10. Success, failure and end states

| End state | Condition | Result |
| --- | --- | --- |
| Success | At least 75 % (3 of 4) anomalies repaired **and** ROV recovered | Full payout, reputation gain |
| Partial | Deadline reached or ROV recovered with unresolved anomalies | Score computed, payout scaled |
| Aborted | Player aborts and recovers | Score with −15 penalty |
| Failed | Battery 0 or hull 0 away from the vessel | No payout, reputation −5 |

Precedence when several conditions apply: `failed` > `aborted` > `success` > `partial`. The terminal
status is frozen by the domain in the same tick that ends the mission; the UI only reads it.

## 11. MVP scope

### In scope

- One cable mission (M-01) on a 40 × 24 tile map.
- One ROV with battery, hull, tool, tether, speed modes.
- Sonar, camera, diagnosis, repair, deployment and recovery.
- Four seeded anomalies, deterministic replay.
- Score, payout, reputation and budget update.
- Canvas 2D renderer + React HUD, keyboard controls.
- Docker image, CI, deterministic tests.

### Out of scope

- Pipeline and offshore missions (documented, not implemented in MVP).
- Multiple ROVs, crew management, equipment shop, upgrades.
- Multiplayer, accounts, leaderboards, persistence, backend, database.
- Procedural maps, 3D, sound design, localisation, mobile-native builds.

## 12. Milestone acceptance criteria

| Milestone | Done when |
| --- | --- |
| M1-Conception | PRD, domain model, architecture and ADRs merged; no `[DOMAIN]` placeholder |
| M2-Initialisation | Repo, Next shell, Canvas skeleton, CI and Docker green; engine contract tested |
| M3-Exploration | Map, ROV movement, battery, tether, sonar and camera covered by tests |
| M4-Intervention | Anomaly detection/diagnosis/repair and mission state machine covered by tests |
| M5-Gestion | Budget, clock, scoring, payout and HUD wired end to end |
| M6-Finalisation | Full test suite, Docker verified, report draft, milestone release PR to `main` |

## 13. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Determinism | Same seed + same intents ⇒ identical snapshots (tested) |
| Tick rate | 10 Hz fixed step; renderer up to 60 fps |
| Performance | Tick < 2 ms, render < 8 ms on a 2020 laptop |
| Accessibility | Semantic HUD, visible focus, `role="alert"` for errors, keyboard-only play |
| Security | No secrets, no network, no `dangerouslySetInnerHTML` |
| Portability | Node 20+, Docker non-root, offline after build |
| Maintainability | `src/domain/` has zero framework imports |

## 14. Open questions (balance only)

| # | Question | Owner |
| --- | --- | --- |
| Q1 | Are 4 anomalies and 600 ticks the right difficulty? | Both |
| Q2 | Should repair be interrupted by current drift? | Both |
| Q3 | Is the 75 % repair threshold for success too strict? | Both — kept at 3 of 4 for M4; revisit after playtest |
