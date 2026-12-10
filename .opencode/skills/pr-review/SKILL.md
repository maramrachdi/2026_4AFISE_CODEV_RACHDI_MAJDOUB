---
name: pr-review
description: Review a pull request for this serious-game repo — branch target, issue linkage, domain purity, tests, anti-cheating, harness guard, CI and Docker evidence. Use when asked to review a PR, approve a change, or check a branch before merge.
---

# PR Review

Review a pull request without editing it. Produce a verdict (`approve` / `request changes`) backed
by evidence, then post it as a PR review comment.

## Preconditions

- The PR targets **`dev`** (or `main` only for a Milestone Release PR).
- The author is not the reviewer. Never approve your own PR.
- You have the PR number or branch name.

## Workflow

### 1. Load the PR

```bash
gh pr view <number> --json number,title,body,baseRefName,headRefName,author,files,statusCheckRollup
gh pr diff <number>
```

Record: base branch, head branch, `Closes #<id>` presence, changed files, CI status.

### 2. Branch and issue gate

- [ ] Base is `dev` (or `main` for a release PR only).
- [ ] Head branch matches `<type>/<issue-id>-<slug>` with `type ∈ feat|fix|test|docs|refactor|chore`.
- [ ] Issue ID in the branch name equals the `Closes #<id>` in the body.
- [ ] The linked issue is assigned, has acceptance criteria, and the PR addresses each one.
- [ ] Non-trivial issue has an implementation-plan comment with ticked checkboxes.

Any failure here is a **blocking** finding.

### 3. Harness and hygiene gate

```bash
node scripts/check-harness-files.mjs
git diff --name-only origin/dev...HEAD
```

- [ ] No `CLAUDE.md`, `.claude/`, `.cursor/`, `.cursorrules`, `.windsurfrules`,
      `.github/copilot-instructions.md`, `GEMINI.md`, `.gemini/`, `.aider*`, `.roo/`, `.continue/`.
- [ ] No secrets, `.env` files, tokens, or credentials.
- [ ] No dead code, unused assets, or unrelated refactors.

### 4. Architecture gate

```bash
rg -n "from ['\"](react|react-dom|next)" src/domain || true
rg -n "Math\.random|Date\.now|localStorage|fetch\(" src/domain || true
rg -n "score|weight|clamp" src/ui src/app
```

- [ ] `src/domain/**` imports no framework, DOM, network, clock, or global RNG.
- [ ] Scoring and transitions are implemented once, in `src/domain/`.
- [ ] UI only renders snapshots and dispatches actions.
- [ ] New rule ⇒ `docs/DOMAIN_MODEL.md` updated in the same PR.
- [ ] New decision ⇒ ADR added/updated under `docs/adr/`.

### 5. Test gate

- [ ] Every new behavior has a deterministic test (fixed seed, no clock, no network).
- [ ] Every constraint in `DOMAIN_MODEL.md §5` maps to a named test.
- [ ] `fix/*` PR contains a regression test that fails without the fix.
- [ ] **Anti-cheating:** diff `tests/` and confirm no assertion was deleted, commented out,
      `.skip`ped, `.todo`ed, or weakened. A test change is allowed only if
      `docs/PRD.md` or `docs/DOMAIN_MODEL.md` changed in the same PR — verify that claim.

### 6. Reproduce locally

```bash
git fetch origin
git switch <head-branch>
npm ci
npm run verify
docker compose build
docker compose up -d
# smoke: GET / returns 200 and contains the game shell
docker compose down
```

Report exact commands and outcomes. Do not accept CI-only evidence for a behavioral claim.

### 7. Verdict

Post one review comment:

```text
Verdict: APPROVE | REQUEST CHANGES

Blocking
- <file:line> — <issue>

Non-blocking
- <suggestion>

Evidence
- npm run verify: pass
- docker compose build: pass
- CI: <status>
- Acceptance criteria: <met / missing>
```

Approve only when every blocking item is resolved and CI is green. Never merge the PR yourself.

## Gotchas

- `gh pr diff` hides deleted-file context; inspect `git diff --stat` for removed tests.
- A green CI run does not prove `docker compose build` if the workflow was skipped — check the run.
- `npm ci` fails on a stale lockfile; that is a real defect, not a CI flake.
- Reviewing a release PR (`dev` → `main`): require every milestone issue closed, a Docker smoke test,
  and at least one teammate approval; do not apply the feature-branch rules.
- Do not "fix" review findings by pushing to someone else's branch without asking.
- The scaffold scenario (`src/domain/scenarios/sandbox.ts`) is temporary: reject features built on it.
