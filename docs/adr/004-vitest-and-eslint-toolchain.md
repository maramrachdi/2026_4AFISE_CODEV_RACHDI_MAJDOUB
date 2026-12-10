# ADR 004 — Vitest + ESLint + strict TypeScript

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Team TBD

## Context

The project needs fast feedback on a pure TypeScript domain, plus CI gates that catch style and
type regressions before review. The domain has no DOM dependency, so a browser-like test
environment is unnecessary overhead.

## Decision

- **Vitest** for unit and integration tests, `environment: "node"`, tests under `tests/`.
- **ESLint** with `next/core-web-vitals`, `--max-warnings=0` in CI.
- **TypeScript** `strict`, plus `noUncheckedIndexedAccess`, `noImplicitOverride`, and
  `noFallthroughCasesInSwitch`.
- One command, `npm run verify`, chains lint → type-check → tests.

## Alternatives considered

1. **Jest + ts-jest.** Mature, but slower cold starts and more configuration for ESM + TypeScript.
2. **Node's built-in `node:test`.** Zero dependencies, but weaker DX (watch mode, assertions,
   coverage) and no ecosystem alignment with the Next.js toolchain.
3. **Playwright end-to-end tests.** Valuable later for the UI, but overkill for the MVP and slow in
   CI; the domain is where the risk lives.
4. **Loose TypeScript.** Faster to write, but hides exactly the bugs (undefined metrics, invalid
   payloads) the domain must reject.

## Consequences

- Positive: sub-second domain tests; failures point at a single pure function.
- Positive: strict types make the `DomainRules` contract self-documenting.
- Negative: `noUncheckedIndexedAccess` forces explicit handling of record lookups.
- Guardrail: CI runs the same `npm run verify` developers run locally; no CI-only flags.
