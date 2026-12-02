# ADR 003 — Seeded Mulberry32 for reproducible runs

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Team TBD

## Context

The game needs stochastic inputs (demand, events, failures) to feel alive, but the course requires
deterministic tests and a defensible simulation. Using `Math.random()` would make tests flaky,
bug reports irreproducible, and scoring non-auditable.

## Decision

Inject a `RandomSource` into every tick. The default implementation is **Mulberry32**, seeded with
a 32-bit integer:

- One generator per session, created by the engine.
- Random draws occur only at mission generation (anomaly layout, types, severities, current jitter),
  in a fixed order; ticks themselves draw nothing.
- Replaying `(seed, ordered actions)` reproduces identical snapshots.
- Seeds are integers; non-integers raise `DomainError`.

## Alternatives considered

1. **`Math.random()`.** Non-reproducible; untestable; rejected.
2. **`seedrandom` / `pure-rand` dependency.** Solid libraries, but a 10-line, well-understood PRNG
   is enough for a course MVP and avoids a dependency.
3. **Pre-generated random tables.** Deterministic, but adds data files and complicates balancing.
4. **No randomness (fully deterministic scenario).** Simplest, but loses the simulation feel and
   weakens the domain model.

## Consequences

- Positive: tests assert exact replay equality; players can share a seed to compare runs.
- Positive: no global RNG state, so multiple engines can coexist in tests.
- Negative: Mulberry32 is not cryptographically secure — irrelevant here, and documented.
- Negative: changing the draw order changes every existing seed's run; such a change requires
  updated golden tests and a note in the PR.
