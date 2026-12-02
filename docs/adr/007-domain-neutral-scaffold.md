# ADR 007 — Domain-neutral scaffold while the domain is pending

- **Status:** Superseded by [ADR 008](008-ocean-tech-domain-and-canvas.md)
- **Date:** 2026-12-02
- **Deciders:** Team TBD
- **Supersedes:** nothing
- **Superseded by:** ADR 008 (OCEAN TECH domain confirmed)

> **Superseded.** The domain was confirmed as OCEAN TECH on 2026-12-02. The scaffold scenario
> (`src/domain/scenarios/sandbox.ts`) remains only until M3, where it is replaced by the cable
> mission. Do not build features on top of it.

## Context

The repository must be scaffolded now (docs, engine, tests, Docker, CI), but the assigned
real-world domain is not confirmed. Writing a full domain model for a guess would create throwaway
code and misleading documentation. Writing no scenario at all would leave the engine, UI, Docker
image, and integration tests unexercised.

## Decision

Ship a **clearly labelled scaffold scenario** (`src/domain/scenarios/sandbox.ts`) with:

- four metrics (`backlog`, `capacity`, `budget`, `quality`),
- three levers (`hire`, `layoff`, `invest-quality`),
- one terminal condition (budget or quality reaches zero),
- the shared weighted scoring formula.

The scenario is marked `SCAFFOLD` in code and in `docs/DOMAIN_MODEL.md`. It exists to prove the
vertical slice (engine → UI → tests → Docker), not to model the course domain.

Exit criteria for removing it:

1. Domain confirmed by the instructor (PRD Q1 closed).
2. Real entities, processes, constraints, levers, and formulas documented in `DOMAIN_MODEL.md`.
3. Real scenario implemented under `src/domain/scenarios/`.
4. `sandbox.ts` and `tests/unit/sandbox.test.ts` deleted; integration tests retargeted.
5. A new ADR records the domain-modelling decisions and supersedes this one.

## Alternatives considered

1. **Guess a domain (hospital, transport, energy).** Would bias the PRD, confuse reviewers, and
   require a full rewrite of docs and tests.
2. **Scaffold without any scenario.** Engine and UI would be unverifiable; Docker smoke test would
   render nothing meaningful.
3. **Wait for the domain before scaffolding.** Blocks CI, Docker, and team onboarding.

## Consequences

- Positive: the full toolchain is proven end-to-end before domain work starts.
- Positive: the domain swap is a contained, testable change.
- Negative: temporary code and tests exist that must be deleted, not extended. Reviewers must reject
  any feature built on top of `sandbox.ts`.
- Risk: the scaffold could drift into the final product. Mitigated by the `SCAFFOLD` markers, this
  ADR, and the exit criteria above.
