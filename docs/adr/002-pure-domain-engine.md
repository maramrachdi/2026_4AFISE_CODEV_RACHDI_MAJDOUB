# ADR 002 — Pure domain engine behind a `DomainRules` contract

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Team TBD

## Context

The graded criteria require the simulation engine (`src/domain/`) to be cleanly separated from the
framework UI and to be covered by deterministic tests. The domain itself is not confirmed yet, so
the engine must survive a scenario swap without being rewritten.

## Decision

Introduce a small generic engine with an explicit scenario contract:

```ts
interface DomainRules<S> {
  createInitialState(): S;
  applyAction(state: S, action: DomainAction): S;
  step(state: S, context: TickContext): S;
  isFinished(state: S): boolean;
  toSnapshot(state: S): SimulationSnapshot;
  score(state: S): ScoreBreakdown;
}
```

`createEngine(rules, { seed })` owns the tick counter, lifecycle guards, and the seeded RNG. The
scenario supplies only pure transitions and a UI-safe snapshot projection.

Purity rules:

- No imports from `react`, `react-dom`, `next`, or DOM globals in `src/domain/**`.
- No `Date.now()`, `Math.random()`, `fetch`, `localStorage`, or filesystem access.
- State is immutable: transitions return new objects, never mutate inputs.

## Alternatives considered

1. **React state as the simulation state.** Simple at first, but scoring and rules become untestable
   without a DOM, and the framework leaks into the domain.
2. **Class-based `Game` object with methods and internal mutation.** Workable, but harder to test
   exhaustively and encourages hidden state; the functional contract keeps each rule isolated.
3. **ECS library (e.g. bitecs).** Overkill for a single scenario and adds a dependency before the
   domain is known.
4. **No abstraction: one scenario module with a global `state`.** Fastest to write, but violates the
   separation requirement and blocks deterministic testing.

## Consequences

- Positive: every rule is a pure function testable in milliseconds; the UI only dispatches intents.
- Positive: swapping the scaffold scenario for the real domain is a contained change.
- Negative: slightly more ceremony (snapshot projection, action payload typing).
- Guardrail: architecture review rejects framework imports in `src/domain/` and duplicated formulas
  in `src/ui/`.
