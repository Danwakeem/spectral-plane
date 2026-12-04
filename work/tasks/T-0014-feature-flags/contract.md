---
id: T-0014
title: Add fail-closed feature flags (OpenFeature over PostHog) and the agent-flags wrapper (R-0003 Task E)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-001, AP-009, AP-017, AP-024, AP-025]
---

## Objective
Implement R-0003 §7 Task E: `spectral-api` can gate new behaviour behind PostHog feature flags through OpenFeature. Flags fail closed (off) whenever PostHog is slow, failing or quota-limited, and can never change security headers or authorization. Agents manage `spectral-` flags only through `scripts/agent-flags`.

## Rationale
Production-only releases (FDN-013) rely on flags: Tasks B–D ship new behaviour off, then roll it out. Task A is live (T-0012, T-0013; https://spectral-api.spectral-plane.workers.dev), so this is next in the order A → E → B → C → D (R-0003 §7.1).

## Relevant decisions
- **R-0003 §3.5 is the design oracle** (`docs/research/R-0003-init003-increment1-design.md`): provider choice, remote evaluation, 30 s per-isolate cache, 300 ms timeout, fail-closed rules, `errorsWhileComputingFlags` handling, the identifiers sent, never-flagged controls, and the key table. **§7 Task E** lists the scope and criteria 1–9. Where this contract and R-0003 differ, this contract wins; report the difference.
- FDN-013: production only; release safety via PostHog flags through OpenFeature. AP-001: prefer open interfaces for auxiliary capabilities.
- FDN-014, decisions 12 and 13: the PostHog key set; agents create flags (always off), target them and roll them out, only through `scripts/agent-flags`. The PostHog MCP stays denied for agents.
- FDN-016: reuse the founder's single PostHog project, **id 27169**, US cloud (`https://us.i.posthog.com`). All flag keys start with `spectral-`. The public project token is `phc_V8pBe64CK3C9MGPQS2Yl6q2xYrOPqSOyw0Dsj5TKOoN`. It is public by design and goes in wrangler `vars`, committed.
- AP-009: the flag client is an adapter-level dependency. Core capability rules (validation, authorization) never read flags.
- AP-017: tests exercise meaningful behaviour; deterministic scripts.
- AP-025 and harness: the flag-management key lives in the founder's agent key folder, which agents can neither read nor name in shell commands (text-matched denies; LES-009/DIS-008). `scripts/agent-flags` must take its key-file path from an environment variable, defaulting to that location, so tests use a fixture path under `$TMPDIR/spectral-plane/T-0014/`. Never run `scripts/agent-flags` against the live PostHog API in this task.

## Scope
- R-0003 §7 Task E scope:
  - the flag client module, with the provider chosen per §3.5 (try the official provider in `workerd`, otherwise the thin `/flags` provider);
  - the cache, the timeout and the fail-closed default;
  - the distinct-id rules;
  - `scripts/agent-flags`, with its offline test.
- One real gated behaviour on `spectral-api`, controlled by flag `spectral-example`, that is harmless and visible to the smoke test. For example, `/healthz` adds `"example": true` only when the flag is on for the caller's distinct id. Since `/healthz` is unauthenticated, decide and document which distinct id it uses (for example, `e2e` when a valid e2e key is presented, otherwise `guest`).
- `scripts/smoke` reports the flag-gated value it observed, without failing on either value, so the executive can check criterion 6.
- `ci-local` guard: the header module must not import the flag client. Task A already provides this guard; extend it only if the flag client's location requires.
- Docs: `workers/api/README.md` (flags section) and a short `scripts/agent-flags --help`.

## Non-goals
- `workers/view`, `/_sdk/`, `speck.page`.
- Creating, changing or deleting any PostHog flag, and any live PostHog API call. The executive creates `spectral-example` (off) after merge.
- Local evaluation or any PostHog secret key.

## Acceptance criteria
1. R-0003 §7 Task E criteria 1–5 and 7 are met, each by a test or guard fixture that fails when the property is broken. List each in `result.md` with the test name.
2. Criterion 6 (prod smoke with the flag off, then on for `e2e`) is done by the executive after merge. `result.md` states exactly what the smoke will print in each state.
3. Criterion 8: in the same PR, update R-0003:
   - correct §8 decision 13's stale wording ("limits a bad toggle to feature off");
   - make the billing wording in §6 conditional;
   - record PostHog's published paid flag tier, citing the pricing page.
4. Criterion 9 (key scope) is a founder or executive check, not this PR. Note it in `result.md`.
5. `scripts/agent-flags` offline tests prove all of the following:
   - the key never appears in output or in error messages;
   - `create` always creates the flag off;
   - any project id other than 27169 is refused;
   - flag keys without the `spectral-` prefix are refused;
   - verbs are limited to `list`, `create`, `target`, `rollout` and `delete`.
6. The Worker never throws because of flags. Every flag failure mode in criterion 1 of R-0003 Task E returns the default with no error response, under `@cloudflare/vitest-plugin`.
7. `scripts/ci-local` passes locally and on GitHub. **`scripts/agent-gh run list --branch t-0014-feature-flags` shows no failed run** (LES-009).

## Dependencies
- T-0012 and T-0013 (merged). Merging this PR deploys to production. Merge only after the executive relays a passing verdict.

## Threat model (optional; required for verification-heavy work)
In scope:
- a flag state that changes headers or authorization;
- a failure path that throws, returns 5xx or caches a failed evaluation;
- a stale `true` served beyond the TTL;
- identifiers beyond those allowed reaching PostHog;
- `agent-flags` leaking the key, or accepting another project or an unprefixed key;
- tests that mock the property under test.

Out of scope: PostHog's own propagation delay; a valid but mistaken toggle (mitigated by never flagging security controls).

## Reviewer definition of done (optional)
Run the suite and mutate each fail-closed rule, the TTL, the identifier filter and each `agent-flags` refusal; each mutation must fail a test. Confirm that the provider choice is justified by an actual run in `workerd`. Blocking: any criterion unmet, or any mutation that survives. Everything else is a suggestion.

## Budget / stopping condition
About 120 tool steps. Stop and report if neither provider works in `workerd`, if a needed package version is unavailable, or if the design conflicts with a founder decision.

## Changes
none
