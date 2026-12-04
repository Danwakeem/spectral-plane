---
id: T-0020
title: Close increment-1 review follow-ups (SDK path allowlist, decode error, log test, flag latency, R-0003 updates)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-024, AP-025]
---

## Objective
Close the small, already-decided follow-ups that the T-0018 and T-0019 reviews left (pass-with-notes), so that increment 1 has no known open defects before Task D.

## Rationale
Each item was found by a reviewer and deferred under LES-007 (final round). They are small, well defined, and independent of the founder's Task D steps.

## Relevant decisions
- R-0003 (`docs/research/R-0003-init003-increment1-design.md`) §4 and DEC-008: the viewer serves only an exact-match list of vendored files under `/_sdk/`.
- The publish-time SDK check is a core rule shared by HTTP and MCP (AP-009). Today it normalises the artifact text, then allowlists versions (`packages/core/src/sdk.ts`, T-0019).
- T-0018: logging is allowlist-only (`logEvent`, plus a runtime log-guard as the first import). The reviewer noted that the permanent API log test no longer covers the two successful metadata reads.
- T-0014 and R-0003 §3.5: flag evaluation has a 300 ms timeout and fails closed. Deploy run 47443025632 read `spectral-example` as **off** for `e2e`, although the flag is targeted and PostHog answers `enabled` in about 150 ms. The likely cause is a timeout right after the deploy.
- Facts to record in R-0003:
  - §8 decision 8: the founder chose the account workers.dev subdomain `spectral-plane` on 2026-12-03, by delete-then-claim.
  - Q3 is closed: per-Worker Editor plus D1 Write was enough for the first deploy (DIS-009).
- LES-009: check `run list --branch`. LES-010: stub-only PATH for tests and mutations, no helpers shadowing system commands, kill process groups. LES-011: enforce with the real parser or at runtime.
- AP-025: no deploy, Cloudflare or PostHog change.

## Scope
1. **SDK path allowlist.** After the existing normalisation and dot-segment resolution, every reference that resolves to a path under `/_sdk/` on the viewer origin must be **exactly** one of the vendored file paths. Generate the list from the asset directory, as the viewer already does. Anything else under `/_sdk/` is refused at publish, for example `/_sdk/@ui-sdk/evil.js`. Update the comment in `packages/core/src/sdk.ts` and `workers/view/README.md` to match.
2. **Decode-limit error.** When publish refuses text because percent or entity decoding is still changing after the round limit, the error says so explicitly, over both HTTP and MCP.
3. **API log test.** Restore the two successful metadata reads to the permanent API log test, asserting only the fixed `logEvent` lines.
4. **Flag latency evidence.** `scripts/smoke` records the elapsed time of the `healthz as e2e` request, which includes flag evaluation, and prints it next to the flag line. It doesn't fail on latency. In `result.md`, recommend keeping or changing the 300 ms timeout, with reasoning; don't change it in this task.
5. **R-0003 updates:** decision 8 (the subdomain) and Q3 closed, with references.

## Non-goals
- Hosting multiple SDK versions, measuring Workers CPU time on 1 MiB publishes, removing `spectral-example` (T-0016), and Task D.

## Acceptance criteria
1. Scope 1: publishing refuses an unlisted `/_sdk/` path, a listed path with any byte changed, and a path that reaches an unlisted file through `..`. It accepts every vendored path. Each is tested over HTTP and MCP, and the mutation "prefix match instead of exact" fails a test.
2. Scope 2: a test proves the decode-limit refusal message names the cause.
3. Scope 3: removing either metadata-read assertion, or changing its expected log line, fails a test.
4. Scope 4: the smoke prints the latency line, and the smoke fixtures cover it.
5. Scope 5: both R-0003 edits are present and cite DIS-009 and the date.
6. `scripts/ci-local` passes, and both `pr checks` and `scripts/agent-gh run list --branch t-0020-increment1-followups` are green.

## Dependencies
- T-0018 and T-0019 (merged). Merging deploys both Workers. Merge only after the executive relays a passing verdict.

## Threat model (optional; required for verification-heavy work)
In scope: an allowlist that matches by prefix or after a different normalisation than the viewer's; tests that pass without exercising the real core; mutation runs reaching real system commands. Out of scope: URLs assembled by script (the CSP is the control).

## Reviewer definition of done (optional)
Mutate the exact-match check (prefix, case, normalisation), the decode-limit message, and the log-test assertions. Each must fail a test. Use a stub-only PATH. Blocking: any criterion unmet. This is defensive verification of our own controls. The executive declares round 2 final if needed.

## Budget / stopping condition
About 60 tool steps.

## Changes
none
