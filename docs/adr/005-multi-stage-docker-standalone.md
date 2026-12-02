# ADR 005 — Multi-stage Docker build with Next.js standalone output

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Team TBD

## Context

The course requires a reproducible Docker deliverable, and CI must prove that
`docker compose build` succeeds on every PR. The image should be small, run as non-root, and need
no runtime secrets or database.

## Decision

Use a three-stage Dockerfile:

1. `deps` — `npm ci` from the committed lockfile.
2. `builder` — `next build` with `output: "standalone"`.
3. `runner` — `node:20-alpine`, copies only `.next/standalone`, `.next/static`, and `public/`,
   runs as the unprivileged `nextjs` user, exposes port 3000.

`docker-compose.yml` builds the same image, publishes `3000:3000`, and healthchecks `/` with `wget`.

## Alternatives considered

1. **Single-stage image.** Simple, but ships the full toolchain and `node_modules` (~1 GB), and
   runs as root by default.
2. **Static export (`output: "export"`) + nginx.** Smaller, but constrains future server features
   and adds a second server technology to maintain.
3. **`node:20-slim`.** Larger than Alpine; the app has no native dependencies that require glibc.
4. **No Docker, run `npm start` in CI.** Would not satisfy the deployment requirement or the CI gate.

## Consequences

- Positive: small runtime image, no build tools in production, non-root by default.
- Positive: the same artifact is used locally and in CI, so "works on my machine" is bounded.
- Negative: standalone output requires keeping `next.config.mjs` in sync; removing it silently
  breaks the runner stage.
- Negative: Alpine's `wget` is used for the healthcheck; switching base images requires revisiting it.
