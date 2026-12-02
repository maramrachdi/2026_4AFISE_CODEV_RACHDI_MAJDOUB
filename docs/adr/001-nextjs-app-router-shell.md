# ADR 001 — Next.js App Router with a thin `src/app` routing shell

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Team TBD

## Context

The course assigns a single frontend framework, and this project was assigned **Next.js**. The
architecture document requires a clean separation between the pure domain (`src/domain/`) and the
UI layer (`src/ui/`). Next.js, however, discovers its App Router only at `app/` or `src/app/`;
there is no supported way to point it at `src/ui/app`.

## Decision

Use Next.js App Router with a deliberately thin routing shell in `src/app/`:

- `src/app/layout.tsx` — document shell and metadata.
- `src/app/page.tsx` — imports and renders a single component from `src/ui/`.
- `src/app/globals.css` — presentation only.

All React components, input wiring, and view formatting live in `src/ui/`. All simulation logic
lives in `src/domain/` and imports nothing from Next.js or React.

## Alternatives considered

1. **Pages Router with `src/pages`.** Same hard-coded directory problem, older data-fetching model,
   and no benefit for a fully client-side game.
2. **Custom bundler (Vite) + React.** Cleaner folder freedom but violates the assigned-framework
   constraint.
3. **A separate workspace package for the UI.** Adds build complexity and a second package boundary
   for no MVP benefit.
4. **Put everything in `src/app`.** Would blur the domain/UI boundary and make domain tests depend
   on framework conventions.

## Consequences

- Positive: framework constraint respected, domain stays framework-free, the shell is easy to audit.
- Negative: one extra indirection between route and UI component; contributors must know that
  `src/app` is not the place for feature code.
- Guardrail: reviewers reject domain logic in `src/app` or `src/ui`; ADR 002 defines the purity rule.
