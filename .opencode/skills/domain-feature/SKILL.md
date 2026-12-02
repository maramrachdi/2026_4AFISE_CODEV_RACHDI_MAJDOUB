---
name: domain-feature
description: Implement a vertical-slice feature or bug fix end to end — issue plan, branch from origin/dev, domain-first code, deterministic tests, docs update, local verify, Docker check, and a PR to dev. Use when starting any feat/fix/test/docs task on this repo.
---

# Domain Feature

Deliver one issue as a small, reviewed vertical slice. Domain fidelity first, UI second.

## Preconditions

- An **assigned** GitHub issue with explicit acceptance criteria exists.
- `origin/dev` is fetched and up to date.
- You know the branch type (`feat`, `fix`, `test`, `docs`, `refactor`, `chore`).

If there is no issue, stop and ask for one. Do not code first and file an issue afterwards.

## Workflow

### 1. Read the issue

```bash
gh issue view <id> --json number,title,body,assignees,milestone,labels
```

Extract acceptance criteria and the milestone. Check `docs/PRD.md` and `docs/DOMAIN_MODEL.md` for
the corresponding rules. If the domain behavior is undefined, update the domain model first.

### 2. Post the plan

For anything non-trivial, comment on the issue:

```text
Implementation plan
- [ ] <step 1>
- [ ] <step 2>
- [ ] Tests: <what will be covered>
- [ ] Docs: <files to update>
```

Tick boxes as work lands. The plan is the contract reviewers check.

### 3. Branch from `dev`

```bash
git fetch origin dev
git switch -c feat/<id>-<slug> origin/dev
```

Never branch from `main`, never commit to `dev`.

### 4. Fixes start with a failing test

For `fix/*`:

1. Add a regression test in `tests/unit/` or `tests/integration/` that reproduces the bug.
2. Run it and confirm it fails for the right reason.
3. Commit the test (`test: reproduce #<id> <symptom>`), then fix.

### 5. Model before code

- Update `docs/DOMAIN_MODEL.md` when a formula, constraint, lever, or process changes.
- Update `docs/PRD.md` when player-facing rules, controls, or scope change.
- Add an ADR when a decision has alternatives and long-term consequences.
- Keep `src/domain/` pure: no React, Next, DOM, clock, network, or `Math.random()`.

### 6. Implement in the domain first

- Add or change the rule in `src/domain/`.
- Keep the `DomainRules` contract; do not leak scenario state into the engine.
- Reject invalid input with `DomainError` and leave state unchanged.
- Expose only UI-safe data through `toSnapshot()` / `score()`.

Then wire the UI in `src/ui/` — render values, dispatch actions, show errors. Never re-implement a
formula in a component.

### 7. Test

```bash
npm test
```

Cover: happy path, boundary values, invalid actions, terminal states, determinism. One test file per
domain module. Every constraint in `DOMAIN_MODEL.md §5` must have a named test.

### 8. Verify locally

```bash
npm run lint
npm run typecheck
npm test
npm run build
docker compose build
```

Fix everything before pushing. If Docker is unavailable locally, say so in the PR and rely on the CI
`docker` job — do not claim it passed.

### 9. Commit atomically

```bash
git add <files>
git commit -m "feat(domain): add <behavior>"
```

Small commits, Conventional Commits, no mixed concerns (docs separate from logic when practical).

### 10. Open the PR to `dev`

```bash
git push -u origin feat/<id>-<slug>
gh pr create --base dev --title "feat: <summary>" --body-file .github/pull_request_template.md
```

Fill the template: summary, `Closes #<id>`, architectural impact, test evidence. Then stop and wait
for a teammate review. Never self-merge.

## Gotchas

- `git switch -c ... origin/dev` is required; `git switch -c ... dev` may use a stale local branch.
- Adding a random draw changes every seeded run — update affected tests deliberately.
- Updating a test is only legitimate when `docs/PRD.md` or `docs/DOMAIN_MODEL.md` changed in the same
  PR; state this explicitly in the PR body.
- The scaffold scenario is temporary — do not extend it with new features.
- `npm run build` catches App Router mistakes that `tsc` and Vitest do not.
- If `npm ci` fails, regenerate `package-lock.json` with `npm install` and commit it; never delete it.
