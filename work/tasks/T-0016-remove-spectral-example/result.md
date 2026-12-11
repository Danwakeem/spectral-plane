---
task: T-0016
author: worker
---

## Summary

`/healthz` no longer reads a flag: it answers `{"status":"ok","version":"<id>"}` and asks PostHog nothing. `spectral-example` is gone from the list of flags the code may read and log, from `scripts/smoke` and from the API README. The flag client, its tests and `scripts/agent-flags` are unchanged. The flag itself still exists in PostHog; the executive deletes it after the deploy (contract, "Changes").

Files changed:

| File | Change |
| --- | --- |
| `workers/api/src/http.ts` | `/healthz` returns `status` and `version` only; the flag lookup and its two imports are removed. |
| `packages/core/src/log-guard.ts` | `spectral-example` removed from `FlagKey` and from the check in `writeRecord`. |
| `scripts/smoke` | Removed `flag_state`, the two `smoke: flag spectral-example for …` lines, and the `smoke: healthz as e2e took … ms (includes flag evaluation)` line, which would now be false. The API version gate is unchanged. |
| `workers/api/README.md` | `/healthz` row, the "Example flag" paragraph, and two remarks that `/healthz` evaluates a flag. |
| `workers/api/test/flags.test.ts` | The client's own tests ask for `spectral-preview-images` (a key the types still allow). The "identifiers sent to PostHog" test sends an update (the `spectral-revise` request) instead of `/healthz`. The state check in the authorization matrix is an update of a page of its own instead of the `example` field. The "gated behaviour on /healthz" group is removed. |
| `workers/api/smoke-test/smoke.test.mjs` | The PostHog stand-in no longer answers for `spectral-example`. "smoke reports the flag on for e2e only" is removed with the lines it read. The two workerd tests with real outbound fetch (nothing from the caller reaches PostHog; a slow PostHog is given up on) use an update instead of `/healthz`. |
| `workers/view/test/view.test.mjs` | The viewer matrix proves its four flag states with an update (`spectral-revise`) instead of the `example` field. |
| `workers/view/test/log-guard.test.mjs` | `/healthz` logs no flag line any more, so the expected output is the publish line alone; one record uses `spectral-preview-images`, so it is still refused for its extra key and not for its flag. |

## Acceptance criteria

1. **No source file outside tests refers to `spectral-example`.** Met. The search below finds only test files: `scripts/agent-flags.test.sh` (an arbitrary key against a stubbed `curl`), `workers/view/test/security-headers.test.mjs` (an arbitrary object key) and the frozen `workers/view/test/fixtures/before-images/*.mjs` (copies of older Worker versions for the rollback-floor test, left as they are).
2. **The prod smoke passes after the change.** Not checked here: it runs in `deploy.yml` after the merge, and the executive checks it. Locally, `scripts/smoke` passes against both Workers in workerd (the `smoke` project, 27 tests).
3. **`scripts/agent-flags list` no longer shows `spectral-example`.** Not done here: a cloud session has no flags key. The executive deletes the flag in PostHog after the deploy and records it.

## How to verify

```
grep -rln "spectral-example" --exclude-dir=node_modules --exclude-dir=.git . | grep -v "^./work/tasks/\|^./docs/research/"
npm run check
npx vitest run --project workers
npx vitest run --project view
npx vitest run --project smoke
```

Output on the implementation commit (`39d03ce`):

```
$ grep -rln "spectral-example" … | grep -v "^./work/tasks/\|^./docs/research/"
./scripts/agent-flags.test.sh
./workers/view/test/fixtures/before-images/api.mjs
./workers/view/test/fixtures/before-images/view.mjs
./workers/view/test/security-headers.test.mjs

$ npm run check
> tsc -p tsconfig.json
(no errors)

$ npx vitest run --project workers
 Test Files  10 passed (10)
      Tests  455 passed (455)

$ npx vitest run --project view
 Test Files  9 passed (9)
      Tests  376 passed (376)

$ npx vitest run --project smoke
 Test Files  1 passed (1)
      Tests  27 passed (27)
```

After the deploy (executive): the `deploy.yml` smoke step prints `smoke: PASS` and no `smoke: flag spectral-example` line; `curl https://<api>/healthz` has no `example` field; then `scripts/agent-flags delete spectral-example` and `scripts/agent-flags list`.

## Limitations and follow-ups

- Criteria 2 and 3 are open until the deploy and the deletion in PostHog.
- Between the deploy and the deletion, nothing reads the flag, so its state in PostHog has no effect.
- The "identifiers sent to PostHog" test used to cover callers without a valid key through `/healthz`. No route asks a flag for such a caller any more, so those two rows are gone; the mapping of other labels to `guest` is still tested directly (`flagDistinctId`), and "is not asked about a caller without a valid key" shows nothing is sent.
- The smoke no longer prints how long `/healthz` took. That number was evidence for the flag timeout only.
- The status is `in-review`, not `done`: see Proposals.
- Browser tests were not run: nothing a browser sees changed.

## Proposals

- The review gate does not accept `status: done` for this task: `scripts/work-check review-gate T-0016` answers `verification.md: missing, or not a regular file`. The contract on `main` says `reviewer: reviewer`, and the branch changed it to `none`; the gate asks for a verdict when a task named a reviewer earlier. So the status is `in-review`. The executive or founder decides: a review with a `verification.md`, or an owner merge.
