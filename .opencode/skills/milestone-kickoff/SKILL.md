---
name: milestone-kickoff
description: Start a milestone properly — audit that its issues exist, split it into vertical slices, create one assigned issue per slice with explicit acceptance criteria, post the step-by-step plan, then hand off to domain-feature. Use at the beginning of M2, M3, M4, M5 or M6, before any code is written.
---

# Milestone Kickoff

A milestone with no issues is **not started**. This skill turns a milestone goal into a set of
assigned, reviewable issues. It is the counterpart of `milestone-release`, which closes a milestone.

## Why this gate exists

`AGENTS.md` §9 requires an assigned issue with acceptance criteria before any code, and a
step-by-step plan comment before non-trivial work. In practice M2 began with zero issues: work
started, then issues were written to match it. That inverts the contract — the issue must describe
the work *before* it exists, so the reviewer knows what "done" means.

## Preconditions

- The previous milestone is merged into `dev`.
- The milestone exists (see the table below; **never** recreate one).
- `origin/dev` is fetched and green.

| Milestone | GitHub number |
| --- | --- |
| `M1-Conception` | 2 |
| `M2-Initialisation` | 3 |
| `M3-Exploration` | 4 |
| `M4-Intervention` | 5 |
| `M5-Gestion` | 6 |
| `M6-Finalisation` | 7 |

## Workflow

### 1. Audit the milestone

```bash
gh api "repos/:owner/:repo/milestones?state=all" --jq '.[] | "\(.number) \(.title) open=\(.open_issues) closed=\(.closed_issues)"'
gh issue list --milestone "<milestone title>" --state all
git fetch origin dev
git log --oneline -5 origin/dev
```

- Issues already exist → do **not** duplicate them; continue from what is there and only add what is
  genuinely missing.
- Milestone missing → create it (§7). Never recreate an existing one: numbers are referenced by the
  course and by other issues.

### 2. Read the source of truth

In this order, for the milestone you are starting:

1. `ROADMAP.md` — current state and the slices planned for the next milestone; if it disagrees with
   the milestone's issues, reconcile them in a roadmap PR instead of silently picking one.
2. `docs/PRD.md` — player-facing scope for this stage.
3. `docs/DOMAIN_MODEL.md` — rules, constraints, formulas.
4. `docs/ARCHITECTURE.md` — folder map and contracts, including which files this milestone creates.
5. `AGENTS.md` §8 (ownership) and §9 (milestone/review rules).
6. The ADRs relevant to the slice.

If the docs disagree with the handoff, **the docs and the domain owner win**. Say so in the issue
rather than silently choosing.

### 3. Split into vertical slices

- One slice = one issue = one PR. No issue spans two owners.
- 3–5 slices per milestone. A slice that cannot be reviewed in one sitting is too big.
- Domain before UI: the renderer can only draw what the snapshot exposes.
- Never invent domain facts in the UI to unblock a UI slice — wait for the domain issue instead.

Assign by the `AGENTS.md` §8 matrix:

| Work | Owner |
| --- | --- |
| `docs/PRD.md`, `docs/DOMAIN_MODEL.md`, `src/domain/**`, `tests/unit/**`, `rapport/**` | Maram Rachdi |
| `src/app/**`, `src/ui/**`, Canvas renderer, `Dockerfile`, `.github/**` | Aymane Majdoub |

### 4. Create one issue per slice

```bash
gh issue create \
  --title "[M3] <slice title>" \
  --milestone "<milestone title>" \
  --assignee <owner> \
  --body-file /tmp/issue.md
```

Body template:

```markdown
## Context

Milestone <name>, <owner> side. Why this slice exists, and which document fixes its contract
(§ references to PRD / DOMAIN_MODEL / ARCHITECTURE / ADR). State what is deliberately out of scope.

## Scope

- file or folder this slice creates or changes
- the rule or contract it implements

## Acceptance criteria

- [ ] <observable, testable statement>
- [ ] <boundary or error case>
- [ ] `npm run verify` and `npm run build` green locally; harness guard OK.
- [ ] PR targets `dev`, links this issue with `Closes`, reviewed by the other teammate — never self-merged.

## Plan

- [ ] Branch `<type>/<id>-<slug>` from `origin/dev`.
- [ ] Implement.
- [ ] Run `npm ci`, `npm run verify`, `npm run build`.
- [ ] Open the PR to `dev`, request review from the other teammate.
- [ ] Review the teammate's PRs in return.

## Notes

- Local `docker compose build` may be unavailable (VirtualMachinePlatform needs an administrator);
  the CI `docker` job is the evidence, and the local DoD checkbox stays unticked.
```

Rules for acceptance criteria:

- Written as observable outcomes, not activities ("grid renders at 960 × 576", not "work on the canvas").
- At least one boundary, error or determinism case for domain work.
- No criterion that cannot be checked by someone else in under five minutes.

### 5. Post the plan comment

`AGENTS.md` §9 requires a step-by-step plan **as a comment** before coding. The `## Plan` section in
the body is the durable version; the first comment is where the boxes get ticked as work lands.

```bash
gh issue comment <id> --body-file /tmp/plan.md
```

### 6. Gate check before any branch

Do not create a branch, a file or a commit until, for that slice:

- [ ] the issue exists in the right milestone,
- [ ] it is assigned to exactly one person,
- [ ] acceptance criteria are explicit,
- [ ] the plan comment is posted.

If any is missing, you are about to repeat the M2 mistake. Stop and fix the issue first.

### 7. Create a milestone only if it is truly missing

```bash
gh api --method POST "repos/:owner/:repo/milestones" \
  -f title="M7-<name>" -f description="<goal>"
```

Creating a duplicate milestone is worse than a missing one: it splits issues and the release audit.
Check `gh api .../milestones` first, always.

### 8. Hand off

Implementation follows `.opencode/skills/domain-feature/SKILL.md`: branch from `origin/dev`, code,
test, verify, PR to `dev`, wait for review.

## Gotchas

- **`Closes #n` does not close an issue when the PR merges into `dev`.** Auto-close only fires on the
  default branch (`main`). Close the issue manually after the merge and record who approved and
  merged it — never claim the keyword did it.
- `--milestone` matches the **title** exactly, not the number. Quote it. A typo silently files the
  issue with no milestone; verify with `gh issue list --milestone`.
- Milestone numbers are historical, not ordered by importance. Use titles in commands and in the PR body.
- Do not open a second bootstrap PR, do not reopen a closed issue, do not re-file an issue that
  already exists under a different title.
- A milestone whose domain slices are unassigned is blocked, not "in progress". Say it is blocked.
- Local Docker may not exist on a machine without administrator rights. The CI `docker` job is the
  evidence; the local DoD checkbox stays unticked and the PR says why.
- Creating an issue is not planning. An issue without acceptance criteria is a wish, and it will be
  rejected in review.

## Done means

- Every slice of the milestone has an issue in that milestone, assigned, with checkable acceptance criteria.
- Each issue has its plan comment posted before its first commit.
- The ownership split matches `AGENTS.md` §8.
- The first slice is handed to `domain-feature` with a branch cut from `origin/dev`.
