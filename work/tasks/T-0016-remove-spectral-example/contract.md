---
id: T-0016
title: Remove the spectral-example flag and its gated behaviour
status: in-progress
objective: INIT-003
assignee: worker
reviewer: none
aps: [AP-017, AP-024]
---

## Objective
Delete the `spectral-example` check, its gated `/healthz` field and the flag itself.

## Rationale
Every flag has a task that removes it (R-0003 §3.5 lifecycle; §7 Task E criterion 7). `spectral-example` exists only to prove the flag path end to end.

## Relevant decisions
- R-0003 §3.5: after full rollout, the next task deletes the flag check and the flag.
- FDN-014: agents manage flags only through `scripts/agent-flags`.

## Scope
- Remove the `/healthz` check and the `example` field, and the smoke lines that report it.
- Keep the flag client, its tests and `scripts/agent-flags`. Tests that use `/healthz` to observe the flag state need another way to do so, or another flag.
- Delete the flag with `scripts/agent-flags delete spectral-example` after the code is deployed.

## Non-goals
- Changing flag evaluation behaviour.

## Acceptance criteria
1. No source file outside tests refers to `spectral-example`.
2. The prod smoke passes after the change.
3. `scripts/agent-flags list` no longer shows `spectral-example`.

## Dependencies
- T-0014 merged, and its R-0003 Task E criterion 6 (smoke with the flag off, then on for `e2e`) checked. Do not start before another flag or test covers the flag path end to end in prod, or the executive decides none is needed.

## Budget / stopping condition
About 40 tool steps.

## Changes
- 2026-12-11 (executive, before work started): started at the founder's request. The dependency is met: `spectral-revise` and `spectral-preview-images` cover the flag path in production, and both stay (the founder dropped Task F on 2026-12-11). `reviewer: none` per FDN-034: this removes a demonstration flag and adds no feature; it merges on green CI. `/healthz` keeps `status` and `version`. In a cloud session `scripts/agent-flags` has no key, so the executive deletes the flag in PostHog after the deploy (criterion 3) and records it in the executive log.
