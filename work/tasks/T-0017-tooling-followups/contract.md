---
id: T-0017
title: Add infra/MANUAL.md and the GitHub drift check, and close the T-0014 tooling follow-ups
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-024, AP-025]
---

## Objective
Do the FDN-018 pre-Task-D pieces (R-0004 decision 1): document every manually managed resource, and add a credential-free drift check for the GitHub `production` environment. In the same change, close the tooling defects left over from T-0014's review.

## Rationale
FDN-018 approved adopting OpenTofu at Task D, with `infra/MANUAL.md` and `scripts/infra-drift-github` before then. T-0014's final review (pass-with-notes) and LES-010 left small tooling gaps. Each is the kind of defect that has already cost review rounds or disturbed the founder.

## Relevant decisions
- FDN-018 (R-0004, `docs/research/R-0004-infrastructure-as-code.md`):
  - §9 decision 1: until Task D, `infra/MANUAL.md` plus `infra-drift-github`.
  - Decision 4: the GitHub environment stays manual, and no GitHub IaC credential exists.
  - Decision 9: the list of manual items.
  - H4: agents may run `scripts/infra-drift-github` (already allowed in `opencode.jsonc`).
  - R-0004 describes the drift check, including printing `secret names: NOT CHECKED` when unauthenticated access is refused, and states that it replaces only R-0003 Task D criterion 4(a).
- FDN-007: agents use only `scripts/agent-gh` for GitHub; the bot has no administration permission. FDN-008/017: Bash plus POSIX utilities, `git` and `jq`.
- LES-009: check `run list --branch` as well as `pr checks`. LES-010: helpers must not shadow system commands, and mutation runs use a stub-only PATH, never reaching `/usr/bin/say` or similar.
- AP-025: read-only. No changes to GitHub settings, Cloudflare or PostHog.

## Scope
1. **`infra/MANUAL.md`:** every resource set up by hand, with its current value or identity and how to change or rotate it. Cover at least:
   - the Cloudflare account subdomain `spectral-plane`;
   - resource tags;
   - the $1 budget alert;
   - the `spectral-prod-deploy` token (90-day rotation steps);
   - Worker secret `PUBLISH_KEY_HASHES` and the e2e key regeneration steps;
   - D1 `spectral-prod` and R2 `spectral-artifacts-prod`;
   - the GitHub `production` environment, its branch rule and its secret names;
   - the PostHog personal key (scope and expiry) and billing limits;
   - flags, which are managed by `scripts/agent-flags`.

   Take the facts from R-0003 §8, R-0004 and the result files of T-0012–T-0014. No secret values.
2. **`scripts/infra-drift-github` with an offline test:**
   - It checks, through public or bot-readable APIs, that the `production` environment exists, that its branch policy is custom with exactly `main` (type branch), and that it has no reviewers.
   - It compares the secret names `deploy.yml` uses with the environment's secret names when it can read them. Otherwise it prints `NOT CHECKED`.
   - It exits non-zero on drift.
   - Add it to `ci-local` only if it needs no network. Otherwise document it as an on-demand check, and keep the offline test in `ci-local`.
3. **T-0014 follow-ups:**
   - (a) A permanent assertion in `scripts/agent-flags.test.sh` that the key never appears in `jq`'s argv (the reviewer's note).
   - (b) Extend the command-shadowing check to every Bash file under `scripts/`, covering both function-definition syntaxes, and rename the existing shadowing helpers (`code` in `deploy-guard`, `reset`/`expect` in older tests).
   - (c) Investigate why executing `scripts/agent-flags` directly fails with ENOENT on the founder's Mac when `bash scripts/agent-flags` works (the file has the `com.apple.provenance` xattr and mode 0700). Fix it if the cause is in the repo; otherwise document the workaround.

## Non-goals
- Any OpenTofu config or `infra/*.tf` (that's Task D).
- Removing `spectral-example` (T-0016).
- Changing GitHub, Cloudflare or PostHog settings.

## Acceptance criteria
1. `infra/MANUAL.md` covers every item in scope 1 and contains no secret value.
2. `scripts/infra-drift-github`, run for real, reports no drift against the live repository. Its offline test fails on each drift fixture: environment missing, extra branch rule, tag rule, a reviewer added, and a secret name missing (when readable).
3. Scope 3(a) and 3(b): a mutation that adds the key to `jq` argv fails a test, and a fixture with a shadowing helper fails the scan. No helper in `scripts/` shadows a command on PATH.
4. Scope 3(c): the cause is reported with evidence, and fixed or documented.
5. `scripts/ci-local` passes. Both `pr checks` and `run list --branch t-0017-tooling-followups` are green.

## Dependencies
- T-0014 (merged), T-0015 (merged), FDN-018 (approved).

## Threat model (optional; required for verification-heavy work)
In scope: a drift check that passes when the environment is missing or loosened; a check that silently skips what it cannot read instead of printing NOT CHECKED; a manual that records secret values. Out of scope: GitHub API outages.

## Reviewer definition of done (optional)
Run the drift check live and against each fixture. Mutate the jq argv assertion and the shadowing scan. Confirm the manual contains no secrets. Run every mutation with a stub-only PATH (LES-010). Blocking: any criterion unmet. Everything else is a suggestion.

## Budget / stopping condition
About 60 tool steps. Stop and report if the bot cannot read the environment's branch policy at all.

## Changes
none
