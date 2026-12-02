# ADR 006 — Three-tier branching with milestone releases

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Team TBD

## Context

This is a graded team repository. Direct pushes to shared branches, long-lived feature branches,
and feature PRs against `main` are the usual causes of lost work, unreviewed code, and a broken
release history. The course also requires traceability between issues, commits, and milestones.

## Decision

Adopt a strict three-tier model:

```text
main  ←  dev  ←  <type>/<issue-id>-<short-slug>
```

- `main` is release-only and updated exclusively by a Milestone Release PR from `dev`.
- `dev` is the integration branch; it only receives reviewed PRs from short-lived branches.
- Every change starts from `origin/dev` on a branch named `<type>/<issue-id>-<slug>`
  (`feat/4-simulation-tick`, `fix/11-score-calculation`, `docs/2-domain-model`).
- No direct commits or pushes to `main` or `dev`; no feature PR targets `main`.
- A release PR is opened only after all milestone issues are merged into `dev`, `docker compose build`
  and a container smoke test pass, and the team approves.
- Pull requests use the repository template, include `Closes #<issue-id>`, and are never self-merged.

## Alternatives considered

1. **GitHub Flow (feature → `main`).** Simpler, but no integration buffer and no milestone gate; it
   contradicts the course's three-tier requirement.
2. **Git Flow with `release/*` and `hotfix/*` branches.** More ceremony than a 4-person course team
   needs; the Milestone Release PR already provides the gate.
3. **Trunk-based development with feature flags.** Excellent at scale, but requires mature CI and
   review discipline the team is still building.

## Consequences

- Positive: `main` always corresponds to a verified milestone; `dev` absorbs integration risk.
- Positive: branch names carry issue IDs, so history is traceable for the exam defense.
- Negative: two merge steps per milestone and occasional `dev` → branch syncs.
- Guardrail: branch protection on `main` and `dev` requires the CI check and one approval; the
  milestone-release skill encodes the checklist.
