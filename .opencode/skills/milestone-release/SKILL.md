---
name: milestone-release
description: Ship a milestone from dev to main — verify every milestone issue is merged, run the full local and Docker checks, open the dedicated release PR, collect team approval, merge, tag, and resync dev. Use at the end of M1, M2, M3, M4, M5 or M6.
---

# Milestone Release

Move a verified `dev` into `main` through one release PR. This is the **only** allowed path to `main`.

## Preconditions

- Milestone name, e.g. `M2-core-simulation-loop`.
- All issues in that milestone are closed and merged into `dev`.
- CI is green on `dev`.
- A teammate is available to approve.

## Workflow

### 1. Audit the milestone

```bash
gh issue list --milestone "<milestone>" --state open
gh pr list --base dev --state open
git fetch origin
git log --oneline origin/main..origin/dev
```

Stop if any milestone issue or PR is still open. Do not release a partial milestone.

### 2. Verify `dev` locally

```bash
git switch dev
git pull --ff-only origin dev
npm ci
npm run verify
npm run build
```

All must pass on the exact commit to be released.

### 3. Verify the container

```bash
docker compose build
docker compose up -d
# smoke: the game shell responds and renders
curl -fsS http://localhost:3000/ > /dev/null
docker compose logs --tail=50
docker compose down
```

Record the image size and the smoke result for the report.

### 4. Update release notes

- Confirm `docs/PRD.md` and `docs/DOMAIN_MODEL.md` reflect what shipped.
- Confirm ADRs exist for every significant decision made during the milestone.
- Draft notes: features, fixes, known limitations, test and Docker evidence.

### 5. Open the release PR

```bash
gh pr create --base main --head dev \
  --title "release: <milestone>" \
  --body "<summary, closed issues, verification evidence>"
```

Rules:

- Base **must** be `main`, head **must** be `dev`.
- No feature or fix PR may target `main`; this is the only exception.
- Request review from at least one teammate who did not author the milestone's changes.

### 6. Merge after approval

- Wait for green CI (guardrails, lint, types, tests, Docker).
- Squash or merge commit according to team convention; never force-push `main`.
- Tag the release:

```bash
git switch main
git pull --ff-only origin main
git tag -a v0.<milestone> -m "<milestone>"
git push origin v0.<milestone>
```

### 7. Resync

```bash
git switch dev
git merge --ff-only origin/main
git push origin dev
```

If `main` contains merge commits not in `dev`, merge `main` back into `dev` through a PR; never
rewrite shared history.

## Gotchas

- Merging `dev` → `main` with failing or missing CI is a grading violation; wait for the check.
- `gh pr create --base main` from a feature branch is forbidden — verify `--head dev`.
- Docker smoke tests can pass on a stale image; use `docker compose build --no-cache` when in doubt.
- A release PR is not a place for last-minute fixes. Send them back through a `fix/*` PR to `dev`.
- Tagging before the merge commit exists produces a tag on the wrong commit; tag after pulling `main`.
- Do not delete `dev` after release; it is the permanent integration branch.
