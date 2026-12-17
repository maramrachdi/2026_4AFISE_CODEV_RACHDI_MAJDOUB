# Domain Model — OCEAN TECH

| Field | Value |
| --- | --- |
| Status | M4-Intervention — domain slice implemented, UI wiring pending |
| Version | 1.1.0 |
| Owner | Maram Rachdi |
| Last updated | 2026-12-17 |
| Source of truth for | entities, state machines, processes, constraints, levers, scoring |
| Implemented in | `src/domain/` (pure TypeScript) |

## 1. Modelling principles

1. **One tick = one atomic transition.** Fixed 10 Hz step, no wall-clock time, no animation-driven state.
2. **State is data, rules are functions.** `step` and `applyAction` are pure: `(state, input) => newState`.
3. **Every number in the HUD is traceable** to a formula in this document and a test in `tests/`.
4. **Randomness is injected.** The only stochastic input is `RandomSource`, used at mission generation.
5. **Constraints are enforced in the domain**, never in the UI.
6. **Simplifications are declared** in §11; a new approximation requires a row there.

## 2. World and coordinates

| Property | Value |
| --- | --- |
| Map | 40 × 24 tiles, tile = 1 m |
| Origin | Top-left `(0, 0)`; `x` east, `y` south |
| Vessel | Tile `(2, 12)`, ROV home and recovery point |
| Cable | Horizontal from `(4, 12)` to `(36, 12)`, 12 segments |
| Depth | 20 m (surface) to 260 m (north trench) |
| Depth model | `depth(y) = 260 − 10 · y`: row 0 is the trench, row 24 the shelf, so the 220 m rating blocks rows 0–3 |
| Structures | 3 static rectangles off the cable row; entering one costs 10 hull and stops the move |
| Current zones | 3 seeded rectangles with a drift vector |
| Tick rate | 10 Hz (100 ms) |

Positions are floating-point tile coordinates. A tile is rendered as 24 × 24 px on a 960 × 576 canvas.

## 3. Entities

| Entity | Attributes | Range / values | Initial |
| --- | --- | --- | --- |
| Company | budget, reputation | budget ≥ 0; reputation 0–100 | 12 000; 50 |
| Vessel | position, deployment point | fixed tile `(2, 12)` | — |
| ROV | position, heading, battery, hull, tool, tether, speedMode, status, depthRating | battery 0–100; hull 0–100; tool 0–100; tether 0–30; speed ∈ {eco, normal, boost}; depthRating 220 m | `(2,12)`, 100/100/100, 30, normal, docked |
| Mission | id, type, deadline, reward, cost, status, clock | deadline 600 ticks; reward 5 000; cost 800 | M-01, planned |
| Cable | segments, inspected flags, total length | 12 segments | none inspected |
| Anomaly | id, type, severity, position, status, diagnosisProgress, repairProgress | severity 1–3; status hidden → detected → diagnosed → repaired / missed | 4 seeded anomalies |
| Environment | current zones, depth bands, visibility | drift 0.05–0.15 tiles/tick | seeded |

Anomaly types: `corrosion`, `crack`, `abrasion`. Severity drives repair time and tool wear. The
`missed` state is terminal bookkeeping for revealed contacts left unresolved; M4 does not invent it
for hidden anomalies and never serialises hidden anomalies.

## 4. State machines

### 4.1 ROV

```mermaid
stateDiagram-v2
    [*] --> Docked
    Docked --> Deployed: deploy
    Deployed --> Active: first movement/sensor action
    Active --> Returning: recover intent
    Active --> Lost: battery = 0 or hull = 0 away from vessel
    Returning --> Recovered: within 1 tile of vessel
    Returning --> Lost: battery = 0 or hull = 0
    Recovered --> [*]
    Lost --> [*]
```

`Active` covers transit, scanning, inspecting and repairing; those are activity flags, not separate
states, so the ROV can always abort a repair and move.

### 4.2 Anomaly

```mermaid
stateDiagram-v2
    [*] --> Hidden
    Hidden --> Detected: sonar contact within 6 tiles
    Detected --> Diagnosed: camera in range for 3 ticks
    Diagnosed --> Repaired: repair progress complete
    Hidden --> Missed: mission ends
    Detected --> Missed: mission ends
    Diagnosed --> Missed: mission ends
    Repaired --> [*]
    Missed --> [*]
```

### 4.3 Mission

```mermaid
stateDiagram-v2
    [*] --> Planned
    Planned --> Active: deploy
    Active --> Success: >= 75% (3/4) repaired and ROV recovered
    Active --> Partial: deadline reached or recovered with unresolved anomalies
    Active --> Aborted: abort and recover
    Active --> Failed: ROV lost
    Success --> [*]
    Partial --> [*]
    Aborted --> [*]
    Failed --> [*]
```

The outcome is assigned once, when the ROV is recovered or lost or the deadline is reached, and is
then frozen in the snapshot. Precedence: `failed` > `aborted` > `success` > `partial`. The earlier
"all anomalies repaired" wording in §10 of the PRD was inconsistent with §5; both now use 3 of 4.

## 5. Tick pipeline

```text
tick n (100 ms):
  1. read queued intents (move, speed, ping, camera, repair, recover, abort)
  2. apply current drift, then movement, then tether/depth/collision checks
  3. resolve sonar ping (cooldown, battery, contact reveal)
  4. resolve camera (light drain, segment inspection, diagnosis progress)
  5. resolve repair progress (range, tool, battery)
  6. drain battery (idle + movement + light + repair)
  7. increment mission clock
  8. evaluate terminal conditions (battery, hull, clock, recovery)
  9. produce an immutable snapshot for the renderer and HUD
```

Order is part of the contract: changing it changes outcomes and requires an ADR plus updated tests.

## 6. Processes

### 6.1 Movement

```text
speed = eco 1.0 | normal 2.0 | boost 3.5        (tiles/s)
step  = speed / 10                               (tiles/tick)
next  = position + normalize(input) × step + currentDrift
```

- Diagonal input is normalized so it is not faster than cardinal movement.
- If `distance(next, vessel) > tether`, the move is rejected on that axis.
- If `depth(next) > depthRating`, the move is rejected.
- Entering a structure tile costs 10 hull and stops the move.
- Axes are resolved independently: when tether, depth or bounds reject one axis, the other axis still applies.
- An idle tick inside a current zone still drifts: the ROV is carried by `drift` with no thrust.
- Movement drain is `0.2 %` per tile/s of the active mode: eco 0.2, normal 0.4, boost 0.7 per tick.

### 6.2 Sonar

- Valid if cooldown is 0 and battery ≥ 2.
- Reveals every anomaly within 6 tiles: `status = detected` if hidden.
- Sets cooldown to 20 ticks and drains 2 battery.
- Does not reveal type or severity.

### 6.3 Camera and inspection

- Toggle costs nothing; while on, drains 0.2 battery/tick.
- Cone: 90° around heading, range 2.5 tiles, line of sight not modelled in MVP.
- A detected anomaly in the cone accumulates `diagnosisProgress`; at 3 consecutive ticks it becomes `diagnosed`.
- Leaving the cone, switching the camera off or leaving the 2.5-tile range resets `diagnosisProgress` to 0.
- `type` and `severity` enter the snapshot only when the contact is `diagnosed`; a `detected` contact remains position-only.
- A cable segment is `inspected` after 5 consecutive ticks with the camera on and the ROV within 2 tiles.
- Every segment within 2 tiles accumulates. Segments are 2.67 tiles wide, so one camera position covers about three of them.
- The 90° cone gate applies to anomaly diagnosis; cable inspection uses range only, so the far end stays reachable at the tether limit.

### 6.4 Repair

- A single `repair` intent selects the nearest `diagnosed` anomaly within 1 tile with tool ≥ 5 × severity.
- Requires: anomaly `diagnosed`, distance ≤ 1 tile, tool ≥ 5 × severity. Invalid targets throw `DomainError`.
- Once selected, progress advances automatically: `repairProgress` increases by 1 per tick while in range; completion at `10 × severity` ticks.
- Drains 0.8 battery/tick and 5 × severity tool durability on completion (clamped to 0).
- Only one repair may progress per tick; a second `repair` intent is rejected until the slot is free.
- Leaving range before completion resets `repairProgress` to 0 and releases the target.
- A completed anomaly becomes `repaired`; type and severity are visible in the snapshot.

### 6.5 Deployment, recovery and abort

- `deploy`: only from `docked`, moves the ROV to the vessel tile, starts the mission clock.
- `recover`: only within 1 tile of the vessel; ends the mission (`success`, `partial` or `aborted`).
- `abort`: sets the mission intent to `aborted`; the ROV must still return to the vessel to be recovered.
- ROV loss or the deadline also ends the run (`failed` or `partial`); the domain freezes the outcome.

## 7. Constraints

| ID | Constraint | Enforcement | Planned test |
| --- | --- | --- | --- |
| C1 | `0 ≤ battery ≤ 100` | clamp after every drain | `rov.test.ts` |
| C2 | Tether ≤ 30 tiles | movement rejected | `movement.test.ts` |
| C3 | Depth ≤ 220 m | movement rejected | `movement.test.ts` |
| C4 | Repair requires `diagnosed` | action rejected | `repair.test.ts` ✅ |
| C5 | Repair range ≤ 1 tile | progress reset and target released | `repair.test.ts` ✅ |
| C6 | Tool ≥ 5 × severity | action rejected | `repair.test.ts` ✅ |
| C7 | One repair per tick | single progress slot | `repair.test.ts` ✅ |
| C8 | Clock ≤ 600 ticks | mission ends | `mission.test.ts` ✅ |
| C9 | `0 ≤ hull ≤ 100` | clamp; 0 loses the ROV | `rov.test.ts` ✅ |
| C10 | Budget ≥ 0 | mission cannot start | `company.test.ts` (M5) |
| C11 | ROV lost away from vessel at battery/hull 0 | terminal state | `mission.test.ts` ✅ |
| C12 | Same seed + intents ⇒ same snapshots | seeded RNG only | `determinism.test.ts` ✅ |
| C13 | Diagnosis after 3 consecutive camera ticks in the 90° cone | progress reset outside cone | `diagnosis.test.ts` ✅ |

## 8. Management levers

| Lever | Cost | Effect | Constraint |
| --- | --- | --- | --- |
| Deploy | 0 | Start the mission at the vessel | ROV docked |
| Speed mode | Battery | 1.0 / 2.0 / 3.5 tiles/s | — |
| Sonar ping | 2 battery, 20-tick cooldown | Reveal contacts in 6 tiles | Battery ≥ 2 |
| Camera / light | 0.2 battery/tick | Inspect segments, diagnose anomalies | — |
| Repair | 0.8 battery/tick, 5 × severity tool | Repair a diagnosed anomaly | Range, diagnosis, tool |
| Recover | 0 | End the mission at the vessel | Within 1 tile |
| Abort | −15 score | Stop the mission early | — |
| Accept mission | Operating cost 800 | Start a new mission | Budget ≥ cost |

The central trade-off: **sonar and boost cover more ground but drain the battery needed to repair and
return**, while slow, camera-heavy inspection maximises diagnosis at the cost of the clock.

## 9. Scoring

```text
coverage   = inspectedSegments / 12
detection  = detectedAnomalies / 4
diagnosis  = diagnosedAnomalies / 4
repair     = repairedAnomalies / 4
efficiency = clamp(1 − 0.5·(batteryUsed/100) − 0.5·(ticksUsed/600), 0, 1)

base    = 100 × (0.30·coverage + 0.25·detection + 0.20·diagnosis + 0.15·repair + 0.10·efficiency)
penalty = 10·missedAnomalies + 0.5·hullDamage + (aborted ? 15 : 0)
score   = clamp(base − penalty, 0, 100), rounded to 2 decimals
payout  = round(5000 × score / 100)
net     = payout − 800
```

Worked example: coverage 0.80, detection 1.00, diagnosis 0.75, repair 0.50, batteryUsed 60,
ticksUsed 480, hullDamage 10, no abort.

```text
efficiency = 1 − 0.30 − 0.40 = 0.30
base       = 24 + 25 + 15 + 7.5 + 3 = 74.50
penalty    = 5.00
score      = 69.50
payout     = 3475
net        = +2675
```

Reputation: `clamp(round((score − 50) / 10), −5, +5)`.

**M4 scope.** `scoreCableMission` returns the weighted base above with `diagnosis` and `repair`
computed from the domain state. The penalty, payout, reputation and budget update remain M5's slice
and are not implemented yet.

## 10. Determinism and randomness

- PRNG: **Mulberry32** (`src/domain/random.ts`). The seed is normalized to an unsigned 32-bit integer
  (`seed >>> 0`), so `-1` and `4294967295` (respectively `2^32` and `0`) replay the same sequence.
- Random draws happen **only at mission generation**, in this order:
  1. anomaly segment indices (4 distinct segments out of 12),
  2. anomaly types,
  3. anomaly severities,
  4. current-zone drift jitter.
- No random draws occur during a tick. Given a seed and an intent sequence, the run is fully
  reproducible and asserted in `tests/integration` and `tests/unit/determinism.test.ts`.
- `phase` is `briefing` while `tick === 0`, `running` after the first tick, and `ended` once
  `isFinished` is true or `tick === maxTicks`. Actions dispatched during briefing are setup intents:
  they do not advance the clock.
- `phase` is re-evaluated after every `dispatch`, so a decision that ends the run (recovering at the vessel) returns an `ended` snapshot immediately.
- M-01 draws nothing during a tick. Generation runs once in `createCableMissionState`, in this order: 4 distinct anomaly segments, anomaly types, anomaly severities, then current zones.
- Snapshots are fresh projections: mutating a returned snapshot never changes engine state.
- The UI passes a seed per mission; the same seed is shown in the debrief for replay.
- `createCableMission(seed)` owns generation, so the engine seed only has to be an integer for M-01.
- M4 freezes the mission outcome (`success` / `partial` / `aborted` / `failed`) in the same tick that
  ends the run. `failed` beats `aborted`, which beats `success`, which beats `partial`.

## 11. Simplifications and fidelity log

| # | Real mechanism | MVP approximation | Risk | Revisit |
| --- | --- | --- | --- | --- |
| S1 | 3D water column and hydrodynamics | 2D top-down grid, current as a constant drift vector | No vertical manoeuvring | Post-MVP |
| S2 | Tether catenary and drag | Hard 30-tile radius | Underestimates tether risk | Post-MVP |
| S3 | Acoustic multipath and noise | Deterministic 6-tile sonar radius | Detection is optimistic | Post-MVP |
| S4 | Manipulator dynamics | Fixed repair duration per severity | Repair feels abstract | M4 review |
| S5 | Fatigue and human factors | Not modelled | No crew management | Out of scope |
| S6 | Weather and vessel motion | Not modelled | Launch/recovery always possible | Out of scope |
| S7 | Terminal `missed` anomaly status | Not serialised; hidden anomalies stay hidden and revealed unresolved contacts keep their last visible state | Debrief cannot list missed faults yet | M5 debrief |

## 12. Glossary

| Term | Definition |
| --- | --- |
| ROV | Remotely operated vehicle; the player-controlled submarine robot |
| Tether | Cable linking the ROV to the vessel; limits range |
| Segment | One of 12 cable sections that can be inspected |
| Anomaly | A defect on the asset: corrosion, crack or abrasion |
| Detection | Knowing a contact exists (sonar), without its type |
| Diagnosis | Identifying type and severity (camera) |
| Tick | Atomic 100 ms simulation step; the only unit of time |
| Snapshot | Immutable, framework-agnostic view of state for the UI |

## 13. Implementation map (through M4)

| Rule | Module | Test |
| --- | --- | --- |
| Map, depth gradient, cable geometry, structures, current zones | `src/domain/world.ts` | `tests/unit/world.test.ts` |
| ROV movement, speed modes, drift, axis resolution | `src/domain/scenarios/cableMission.ts` | `tests/unit/movement.test.ts` |
| Battery, hull, deployment, recovery, abort, loss (C1, C9, C11) | `src/domain/scenarios/cableMission.ts` | `tests/unit/rov.test.ts` |
| Sonar reveal, cost, cooldown | `src/domain/scenarios/cableMission.ts` | `tests/unit/sonar.test.ts` |
| Camera inspection, light drain | `src/domain/scenarios/cableMission.ts` | `tests/unit/camera.test.ts` |
| Camera diagnosis cone and 3-tick streak (C13) | `src/domain/scenarios/cableMission.ts` | `tests/unit/diagnosis.test.ts` |
| Repair intent, progress, tool wear, single slot (C4–C7) | `src/domain/scenarios/cableMission.ts` | `tests/unit/repair.test.ts` |
| Mission clock, deadline, outcome classification (C8, C11) | `src/domain/scenarios/cableMission.ts` | `tests/unit/mission.test.ts`, `tests/unit/cable-mission.test.ts` |
| Full mission invariants, replay and M4 typed snapshot | — | `tests/integration/cable-mission.test.ts` |
| Typed UI projection | `src/domain/snapshot.ts` | `tests/unit/rov.test.ts`, `tests/unit/sonar.test.ts` |

Tuning constants live next to the rules they drive: `SONAR_RANGE` 6, `SONAR_COST` 2, `SONAR_COOLDOWN_TICKS` 20,
`INSPECTION_RANGE` 2, `INSPECTION_TICKS` 5, `DIAGNOSIS_TICKS` 3, `CAMERA_RANGE` 2.5, `CAMERA_CONE_DEGREES` 90,
`REPAIR_RANGE` 1, `REPAIR_TICKS_PER_SEVERITY` 10, `REPAIR_TOOL_WEAR_PER_SEVERITY` 5,
`REPAIR_BATTERY_DRAIN` 0.8, `SUCCESS_REPAIR_RATIO` 0.75, `LIGHT_DRAIN` 0.2, `IDLE_DRAIN` 0.05,
`RECOVER_RADIUS` 1, `TETHER_RADIUS` 30, `ROV_DEPTH_RATING` 220, `CABLE_MISSION_MAX_TICKS` 600.

### Milestone boundary

- **M3 (done)**: world, piloting, battery, tether, depth, collision, sonar contacts, cable inspection,
  clock, terminal states, snapshot, score base. A sonar contact was `detected` and nothing more.
- **M4 (domain done in this slice)**: `detected → diagnosed → repaired`, camera cone gate, repair progress
  and tool wear (C4–C7), mission outcome classification (success / partial / aborted / failed), typed
  contact payload, activated diagnosis/repair score weights. UI wiring is a separate issue (#23).
- **M5**: score penalty, payout, reputation, budget, debrief, HUD wiring of the new counters.

### Balance note

At normal speed a round trip from the vessel to the 30-tile tether limit and back costs more than 100 % battery
(300 ticks × 0.45 %). The mission is therefore a one-way exploration with a planned recovery, not a loop.
This is the difficulty question already open as `PRD.md` Q1 and is not changed by this slice.