# ADR 011 — M5 economy: deploy debit, score penalty and frozen terminal settlement

- Status: accepted
- Date: 2026-12-26
- Milestone: M5-Gestion
- Supersedes: none
- Related: ADR 002 (pure domain engine), ADR 009 (typed mission snapshot), ADR 010 (M4 intervention), issue #30

## Context

`docs/PRD.md` §9/§10 and `docs/DOMAIN_MODEL.md` §8/§9 define an economy that M4 deliberately left
documented-but-unimplemented: an 800-credit operating cost, a penalty on unrepaired anomalies and
hull damage, a score-scaled payout and a reputation delta. M5's domain slice (issue #30) has to make
those numbers real without duplicating any rule in the UI and without revealing hidden anomalies on
the debrief (ADR 010).

Four design points needed a decision:

1. **When is the operating cost debited?** On `deploy` (mission acceptance) or at settlement?
2. **How is hull damage measured?** As an instantaneous hull deduction or as an accumulated total?
3. **How is the settlement published?** Live on every `score()` call or once on the terminal tick?
4. **What is `missedAnomalies`?** A list of unresolved faults or a count only?

While aligning the formulas, we also found an internal contradiction in the §9 worked example:
it used `repair = 0.50` (2 of 4 anomalies repaired) together with `0 missed`, which cannot hold when
`missedAnomalies = 4 − repairedAnomalies`.

## Options

### Operating cost

1. Debit 800 on `deploy`, refuse with `DomainError` when `budget < 800` (C10), credit `payout` at
   settlement. Makes the budget constraint real before launch and matches `net = payout − 800`.
2. Net the cost out only at settlement — simple, but C10 ("mission cannot start") becomes meaningless.
3. Debit per tick — no basis in the spec and adds an unnecessary failure mode.

### Hull damage

1. Accumulate only hull points actually lost to structure collisions, clamped to `[0, 100]`.
   A collision that drops hull from 5 to 0 adds exactly 5, not the nominal 10.
2. Add 10 per collision event — over-penalises a fatal hit and can exceed the hull range.
3. Derive `100 − finalHull` — equal here, but loses the per-tick accumulation and cannot express
   repairs or future hull recovery.

### Settlement publication

1. Compute `missionSettlement` once inside `withOutcome` on the terminal tick, store it as
   `CableMissionState.result`, update `company.budget`/`reputation` there, and make repeated
   `withOutcome` calls and post-settlement `stepCableMission` no-ops. `MissionSnapshot.result` is an
   optional frozen copy; `score()` remains a pure computation used for the live HUD.
2. Recompute the payout on every snapshot — risks double-crediting the budget or drifting if a state
   is stepped again.
3. Let the UI derive payout and reputation from `score()` — violates the rule that all scoring and
   state transitions live in `src/domain/`.

### Missed anomalies

1. Publish `missedAnomalies` as a count in `MissionResultSnapshot` and never serialise hidden
   anomalies (keeping ADR 010's anti-leak union intact).
2. Add `status: "missed"` to hidden anomalies in `ContactSnapshot` — reveals the exact number and
   position of unfound faults the player never earned.
3. Omit the count — the debrief cannot show what the penalty was for.

## Decision

- `CompanyState` (`budget` 12000, `reputation` 50) lives in `CableMissionState`; `budget` and
  `reputation` are projected in `MissionMetrics`.
- `deploy` is mission acceptance: it throws `DomainError` when `budget < mission.cost` (C10) and
  otherwise debits `800` before moving the ROV to `deployed`.
- `hullDamage` accumulates the hull points actually lost on each tick (`previousHull − newHull`,
  clamped to `[0, 100]`), alongside the usual C9 clamp.
- `missionPenalty = round2(10 × (4 − repaired) + 0.5 × hullDamage + (aborted ? 15 : 0))`,
  `finalScore = round2(clamp(base − penalty, 0, 100))`,
  `payout = failed ? 0 : round(5000 × finalScore / 100)`, `net = payout − 800`,
  `reputationDelta = failed ? −5 : clamp(round((finalScore − 50) / 10), −5, +5)`.
- `withOutcome` classifies the outcome, computes `missionSettlement` once on the terminal tick,
  credits `payout` to `budget`, applies `reputationDelta` to `reputation` (clamped `[0, 100]`) and
  freezes the result in the state and in `MissionSnapshot.result`. `stepCableMission` stops once the
  result exists or the deadline is reached, so settlement is idempotent.
- `ScoreBreakdown` gains optional `base` and `penalty`; `scoreCableMission` returns the five weighted
  components plus `base`, `penalty` and `total = finalScore`. This keeps the generic
  `ScoreBreakdown` contract compatible with the engine and other scenarios.
- `MissionResultSnapshot` publishes `missedAnomalies` as a **count only** (plus `hullDamage` and
  `aborted`), never contacts or hidden anomaly ids.
- The §9 worked example is corrected: `coverage 0.80, detection 1.00, diagnosis 0.75, repair 0.50,
  batteryUsed 60, ticksUsed 480, hullDamage 10` gives `base 74.50`, `penalty 10×2 + 5 = 25.00`,
  `score 49.50`, `payout 2475`, `net +1675`, `reputationDelta 0`. Both `PRD.md` and
  `DOMAIN_MODEL.md` are updated to match.

## Consequences

- The domain owns all economic rules; the UI (issue #31) only renders `metrics` and `mission.result`.
  No HUD, debrief or Canvas file is changed by this PR.
- Budget can never go negative: deployment is gated by C10 and payout is non-negative, so crediting
  it keeps `budget ≥ 0`. The `Math.max(0, ...)` guard in `withOutcome` is defensive only.
- Live `score()` now includes the penalty, so the HUD's live score reflects unrepaired anomalies
  and hull damage before the terminal tick.
- Terminally settled states are frozen: replaying the same seed and intents produces identical
  budgets, reputations and results, asserted in `tests/unit/economy.test.ts`.
- A failed run loses the 800-credit operating cost, gets no payout and loses 5 reputation; that
  trade-off is now observable to the player rather than only documented.

## Alternatives rejected

- Deferring the debit to settlement: weakens C10.
- Counting nominal 10 hull per collision: over-penalises fatal hits.
- Recomputing settlement on every snapshot: risks double-crediting and non-idempotent state.
- Serialising `missed` hidden anomalies: would break the anti-leak guarantee of ADR 010.
