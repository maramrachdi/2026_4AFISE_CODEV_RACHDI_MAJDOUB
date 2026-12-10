---
name: Bug
about: Regression with a reproducible failing case
title: "fix: "
labels: ["type/fix"]
---

## Symptom

<!-- What the player or developer observes. -->

## Reproduction

1. 
2. 
3. 

Seed / actions (if simulation-related):

## Expected behavior

## Regression test

<!-- Name the test that will fail before the fix. It must be added first. -->

`tests/unit/...::...`

## Constraints

- [ ] Fix must not weaken or skip existing assertions
- [ ] Fix must not change documented behavior without a PRD/DOMAIN_MODEL update
