# ADR 009 — Typed mission snapshot without breaking the engine contract

- Status: accepted
- Date: 2026-12-10
- Milestone: M3-Exploration
- Supersedes: none
- Related: ADR 002 (pure domain engine), ADR 008 (OCEAN TECH domain and Canvas)

## Context

`docs/ARCHITECTURE.md` §4 promised that "`SimulationSnapshot.metrics` is replaced in M3 by a typed
mission snapshot (ROV, anomalies, cable, clock) that the renderer consumes". `metrics` is currently
`Readonly<Record<string, number>>`, which is fine for a HUD but useless for a renderer: a canvas needs
positions, a cable, current zones and a heading, not loose numbers.

M3 also has to keep the tree green. `GameShell` is still the sandbox UI: it imports `sandboxRules`,
dispatches `hire` / `layoff` and prints `metrics` by key. Deleting the scaffold in the same PR as the
domain would break `npm run build`, which the Definition of Done forbids.

## Options

1. **Replace `metrics` with `MissionSnapshot`.** Clean end state, but every existing scenario and test
   stops compiling, and the UI cannot be fixed by the domain owner without trespassing on Aymane's
   `src/ui/**` ownership.
2. **Second, parallel field on the snapshot.** Keep `metrics` and add the typed world view. No
   breaking change; the UI migrates in its own slice.
3. **Overload the snapshot type.** Make `DomainRules` generic in a snapshot type. More precise, but it
   rewrites the contract every scenario implements (ADR 002) and touches the engine signature.

## Decision

Option 2, with the metrics type kept generic:

- `SimulationSnapshot<M extends Readonly<Record<string, number>> = Readonly<Record<string, number>>>`
  keeps `metrics: M`, so a scenario can type its HUD numbers (`MissionMetrics`) while the default keeps
  every existing call site and test compiling.
- `SimulationSnapshot.mission?: MissionSnapshot` carries the typed world (map size, vessel, cable
  segments, current zones, structures, ROV pose, sonar contacts, clock, mission status).
- The split is semantic, not duplicated: `metrics` is what the HUD formats, `mission` is what the
  renderer draws. Battery, hull and clock appear only in `metrics`.
- Hidden anomalies are never serialised. `mission.contacts` contains detected contacts only, which is
  the anti-leak rule of §6.

The sandbox scenario stays in the tree until the UI slice switches `GameShell` to
`createCableMission(seed)`; that PR removes `sandbox.ts`, `sandbox.test.ts` and `game-loop.test.ts`'s
sandbox assumptions together.

## Consequences

- No existing rule, test or UI file changes because of the snapshot shape; `tsc` and the 39 pre-M3 tests
  stay green.
- The renderer can be built against a real contract without inventing facts in the UI.
- One transitional duplication: `GameShell` still reads the sandbox metrics. It disappears with the UI
  slice, not later.
- Removing `metrics` entirely would be a cleaner end state, but it is a breaking contract change with no
  benefit once the HUD consumes `MissionSnapshot`; this ADR can be revisited in M5 if the HUD moves to
  the typed payload.

## Alternatives rejected

- Replacing `metrics` now: red build and cross-owner edits in a domain PR.
- A `Record<string, unknown>` payload: loses the types that make the renderer safe.