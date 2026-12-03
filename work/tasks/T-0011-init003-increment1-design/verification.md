---
task: T-0011
reviewer: reviewer
verdict: pass-with-notes
---

## Criteria

Reviewed revision 6, `acf3f79450d6062fc081862a401671295d12f8c8`. Scope is the three revision-5 blockers and factual accuracy of their fixes. References below are to `docs/research/R-0003-init003-increment1-design.md` (R-0003).

1. **Step gating and rollback — design passes.** R-0003:378–423,679–682: checkout establishes `origin`; `fresh` emits an explicit boolean string and fails on lookup error; every release step requires `'true'` as well as GitHub's implicit `success()`. The separate `deploy_start` step emits `started=true` before either Worker deploys, and rollback requires both `failure()` and that marker. The guard and fixtures now cover order and the predicates, not just the presence of a script. [GitHub expressions](https://docs.github.com/en/actions/reference/workflows-and-actions/expressions#status-check-functions), [steps context](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#steps-context), and [workflow output commands](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#setting-an-output-parameter) confirm the underlying semantics.
2. **Flag trust — design passes; one stale explanatory sentence remains.** R-0003:479–499,758–773 rejects the entire response when `errorsWhileComputingFlags` is true, even if the requested flag appears computed. Nothing from the response is cached. [PostHog's Flags API](https://posthog.com/docs/api/flags) documents the top-level partial-error indicator and quota envelope. The 30-second TTL bounds reuse of a local entry, not PostHog propagation. The operative §3.5 explicitly says a valid mistaken `true` enables a feature; the safety property is that headers and authorization are never gated. Task E retains the behavioral matrix.
3. **PostHog organization allowance, limit and project count — design passes with a bootstrap dependency.** R-0003:619–649,824–827 now conditions flag cost on organization-wide usage and requires the founder to record existing usage and the lowest accepted limit for each relevant product, rather than assume that value is `$0`. [PostHog billing common questions](https://posthog.com/docs/billing/common-questions) explicitly says usage is combined into one bill and allowance, and that the free plan includes **one project**; adding a card upgrades the organization to create more. [Pricing](https://posthog.com/pricing) independently lists one project on Free, 1M flag requests/month across the organization, and $0.0001 per request for the next million. [Limits and alerts](https://posthog.com/docs/billing/limits-alerts) specifies product-level dollar limits but no minimum. The actual setting remains unverified and is properly a bootstrap check.

`git diff 972331d..HEAD` contained the scoped changes; `git diff --check origin/main...HEAD` returned clean. `scripts/ci-local` passed at `acf3f79` (203 identity, 95 CI and 168 work-check tests, lint, ShellCheck and contract-diff). `scripts/agent-gh pr checks 23 --repo Danwakeem/spectral-plane` showed both passing checks. I read the revision summary through `scripts/agent-gh pr view 23 --repo Danwakeem/spectral-plane --comments`.

## Adversarial checks

- Independently evaluated the stated workflow predicates for six cases: stale SHA, failed lookup, failed pre-deploy migration, fresh happy path, partial deploy failure, and smoke failure. The ordinary gate and rollback gate both evaluated false for stale/lookup/migration; only the ordinary gate evaluated true on the happy path; only rollback evaluated true after partial deploy or smoke failure. This checks the design's predicates, not a live Actions run.
- Challenged fail-closed with a response containing both the requested `true` and `errorsWhileComputingFlags: true`: the revised rule gives false and does not cache. A successful cached `true` before a remote toggle can still be served within its local TTL; that outcome is now disclosed in the operative rule.
- Checked an existing Free organization with one project and an account whose minimum product limit is positive: the former cannot add a dedicated project without upgrading; in the latter, provider cutoff is at the configured limit, not necessarily at the free allowance. The design requires founder checks before relying on either assumption.

## Alignment

The design closes the three prior blockers without reopening the founder's deploy or flag-management decisions. The remaining notes are to be carried into the implementation and bootstrap checks, not treated as live verification. No deployment, account login or provider settings change was made.

## Blocking issues

None in the agreed final-round design scope.

## Suggestions

- **Carry into Task A:** Ensure `deploy` cannot suppress either Worker's failure (`continue-on-error` or shell masking); GitHub's [steps context](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#steps-context) documents that `continue-on-error` changes a failed step's conclusion to success. The guard at R-0003:421–422 explicitly bans it for smoke and rollback but not deploy. Add a deploy-suppression fixture and a lookup-error fixture (no mutation, no restore). Compare the SHA field from `git ls-remote`, not the entire output line. Treat the freshness comparison as a snapshot, not a promise that `main` cannot advance after the check.
- **Carry into Task E:** Remove the remaining contradictory sentence at R-0003:846 (“limits a bad toggle to feature off”). Use §3.5 as the implementation oracle: a valid mistaken `true` enables the feature, and timeout/quota responses after local cache expiry default off.
- **Carry into Task E / founder bootstrap:** Apply the conditional budget wording throughout. R-0003:637 still says exceeding the free tier stops evaluation rather than charging; a positive limit may allow charges first. Qualify that sentence and the total at line 622, and record the published paid tier rather than leaving it unresolved in Q9. If the founder chooses to reuse an existing project, confirm the resulting flag-key scope before provisioning; a naming prefix alone does not restrict a project-scoped key.
