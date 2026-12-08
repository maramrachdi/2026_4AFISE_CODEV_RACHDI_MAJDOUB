## Summary

<!-- What changed and why, in 2–4 sentences. -->

## Linked issue

Closes #

## Type of change

- [ ] `feat` — new behavior
- [ ] `fix` — bug fix (regression test added first)
- [ ] `test` — tests only
- [ ] `docs` — documentation / ADR
- [ ] `refactor` — no behavior change
- [ ] `chore` — tooling / CI

## Branch check

- [ ] Branch is `<type>/<issue-id>-<slug>` created from `origin/dev`
- [ ] This PR targets **`dev`** (release PRs `dev` → `main` are the only exception)
- [ ] I did not commit directly to `main` or `dev`

## Architectural impact

<!-- Domain contracts, scoring formulas, state machines, new dependencies, or "none". -->

- Domain layer touched: yes / no
- `docs/DOMAIN_MODEL.md` updated: yes / no / n-a
- ADR added or updated: yes / no / n-a

## Test evidence

<!-- Paste the commands you ran and their result. CI is not a substitute for local evidence. -->

```text
npm run lint      -> 
npm run typecheck -> 
npm test          -> 
npm run build     -> 
docker compose build -> 
```

## Test-change justification

<!-- Required only if tests/ changed. Cite the PRD or DOMAIN_MODEL change that justifies it. -->

## Review checklist

- [ ] Acceptance criteria from the linked issue are met
- [ ] `src/domain/` has no React/Next/DOM/network/clock/`Math.random` imports
- [ ] No test was deleted, skipped, or weakened
- [ ] No secrets, dead code, or unrelated changes
- [ ] No forbidden AI-harness files (`CLAUDE.md`, `.cursorrules`, …)
- [ ] Ready for teammate review — **I will not self-merge**
