# ADR 010 — M4 intervention: repair intent, anti-leak contacts and mission outcomes

- Status: accepted
- Date: 2026-12-17
- Milestone: M4-Intervention
- Supersedes: none
- Related: ADR 002 (pure domain engine), ADR 008 (OCEAN TECH domain and Canvas), ADR 009 (typed mission snapshot), issue #22

## Context

M3 ends with a position-only sonar contact. M4 has to close the loop of `docs/PRD.md` §4: the player
must identify the contact with the camera, repair it with the arm, and receive a terminal mission
outcome. Three ambiguities had to be settled before writing code:

1. `PRD.md` §5 defines success as **at least 75 %** of anomalies repaired, while §10 and
   `DOMAIN_MODEL.md` §4.3 said **all** anomalies. The PRD open question Q3 asked whether 75 % was too
   strict. With four anomalies, 75 % means 3 of 4.
2. A repair could be modelled as a held key, a target consumed on `repair`, or a target selected by a
   single press that then progresses automatically. The UI must not re-implement range or tool checks.
3. Exposing `type`/`severity` on a sonar contact would leak information the player has not earned;
   a discriminated snapshot union is needed so TypeScript prevents accidental access.

## Options

### Success threshold

1. Keep "all anomalies repaired" — simple, but contradicts PRD §5 and makes partial success rare.
2. Use 75 % (3 of 4) — matches PRD §5, gives a reachable success state, and keeps one anomaly as a
   meaningful trade-off.
3. Make the threshold configurable — unnecessary for a fixed MVP mission.

### Repair control

1. Held `R` key — easy to start, but progress would stop if the key is released and the UI would own timing.
2. Single press selects the nearest valid target, then the domain advances progress each tick while
   the ROV stays in range — one intent, all rules in the domain, deterministic replay.
3. `repair` payload with a target id — requires the UI to know anomaly ids and validity, leaking rules.

### Contact payload

1. One flat `ContactSnapshot` with optional fields — the renderer can read `type` on a `detected`
   contact by mistake.
2. Discriminated union on `status` — `detected` has only id/position/status; `diagnosed` adds type,
   severity and repair progress; `repaired` adds type and severity. The compiler enforces the gate.
3. Separate arrays per status — more HUD plumbing and easy to desynchronise.

## Decision

- Success is **at least 3 of 4 anomalies repaired and the ROV recovered**. §10 of the PRD and §4.3 of
  the domain model are updated to agree with §5. Q3 stays open as a balance question, not a rule change.
- `repair` is a parameterless intent. It selects the nearest `diagnosed` anomaly within 1 tile with
  tool ≥ 5 × severity. Progress advances one tick at a time while in range; leaving range resets
  progress and releases the target. A second `repair` intent is rejected while the single slot is busy.
  Invalid selections raise `DomainError`.
- Diagnosis requires 3 consecutive ticks with the camera on, within 2.5 tiles and inside the 90°
  cone (±45° from `rov.heading`). Leaving the cone, turning the camera off or leaving range resets the
  streak. Type and severity appear only when the contact becomes `diagnosed`.
- `ContactSnapshot` is a discriminated union. Hidden anomalies are never projected; `detected`
  contacts are position-only. `MissionMetrics` gains `diagnosedAnomalies` and `repairedAnomalies`.
- `MissionStatus` gains `success`, `partial` and `failed`. The outcome is frozen when the ROV is
  recovered or lost or the deadline is reached. Precedence: `failed` > `aborted` > `success` >
  `partial`. An abort intent still has to be followed by recovery; a lost ROV always fails.
- `scoreCableMission` activates the documented `diagnosis` (0.20) and `repair` (0.15) weights.
  Penalty, payout, reputation and budget remain M5.
- `missed` stays a documented modelling concept but is not serialised in M4, so hidden anomalies can
  never be exposed on the end screen.

## Consequences

- The domain owns diagnosis, repair progression and outcome classification; the UI only renders the
  snapshot. UI issue #23 binds `R` and draws the new fields without duplicating a rule.
- `GameShell` gains three status labels only so `Record<MissionStatus, string>` still type-checks. No
  control or rule was added to the UI in this PR.
- Tests are deterministic: `diagnosis.test.ts`, `repair.test.ts`, `mission.test.ts` plus updated
  cable-mission unit/integration tests. `npm run verify` and `npm run build` are green.
- A second `repair` press while busy is an error rather than a silent retarget; the UI should show the
  active repair before offering another one.
- The 75 % threshold and the hidden `missed` status may be revisited with the M5 debrief and a playtest.

## Alternatives rejected

- "All anomalies repaired" success rule: contradicts PRD §5.
- Held-key repair: moves timing into the UI and breaks deterministic replay.
- Optional fields on a flat contact: makes anti-leak a convention instead of a type guarantee.
- Exposing hidden anomalies as `missed`: would reveal information the player never earned.
