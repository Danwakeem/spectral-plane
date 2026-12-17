---
task: T-0159
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: d545ae54337fd3026a68f218d1cc4e4a6c9d672f
verdict: pass-with-notes
---

# T-0159 verification

Two review rounds, risk `standard`. Each round reviewed one commit on origin/main 3960a69 (branch `t-0159-final`), so `git diff origin/main` was the whole change. I did not rely on `result.md`: I read the code and ran the checks myself. I never called production. I changed no tracked file; the only change in the worktree is this file. Scratch: `$TMPDIR/spectral-plane/T-0159/review/`.

## Round 1 (1144f0e): one blocking finding

`scripts/infra-drift-github` requires every secret that `deploy.yml` names to exist in the `production` environment. The workflow now names `SMOKE_STANDING_LINK`, which does not exist yet and which the docs call optional. So the founder's drift check went from "no drift" to `DRIFT: secret SMOKE_STANDING_LINK … is missing from production` (exit 1). Its test, `bash scripts/infra-drift-github.test.sh`, went from 114/114 on origin/main to 108 passed, 6 failed. That is existing behaviour broken.

## Round 2 (d545ae5): fixed

- `infra-drift-github` has an explicit `OPTIONAL_SECRETS='SMOKE_STANDING_LINK'`. Such a name is skipped only when it is absent, and it prints `secret SMOKE_STANDING_LINK (production): optional, not set`.
- Every other name goes through the unchanged required check. The existing loop still reports each of `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` and `E2E_PUBLISH_KEY` as drift when it is missing. A secret the workflow does not use is still drift.
- New test cases: the optional secret absent gives no drift; the secret present gives "checked (4)" and no "optional" line.
- MANUAL step 2 now says the agent must use a key of the founder's own account. This matches `mayActOn`: a key with an account acts only on that account's pages.

## Criteria

1. **Passes on the setting on, skips when unset, fails naming the step on the setting off: pass.**
   - The new smoke test case passes with the setting on: `standing page: guest reads …`, `guest change: accepted`, `guest reads the change …`, then `smoke: PASS`.
   - The passing case now has the line `smoke: standing page: skipped (SMOKE_STANDING_LINK is not set)`.
   - The fault case for the setting off fails on the `standing page:` lines.
   - **The empty string, which is what GitHub passes for a missing secret, is skipped.** I ran the step's own `if` with the variable unset, set to `""` and set to `x`. Unset and empty both print the skip line; only `x` runs the step. So until the founder adds the secret, the smoke result and the deploy are unchanged.
   - The requests and expected answers match the real code:
     - `workers/view/src/index.ts` `state()`: JSON with status 200 for a successful read or change, a plain 404 for an unknown link.
     - `viewState`: `{seq, visitorsCanChange, slots: {k: {value, seq, at, by}}}`.
     - guest `writeState`: returns `{key, seq}`, requires `baseSeq ≥ 1`, and a missing slot is `not_found` ("only the page's agent creates slots"). This confirms a guest can only change an existing slot, as the step's comment and MANUAL step 2 say.
     - The store writes guest changes with `created_by 'guest'`, which `viewState` reports as `by: "guest"`.
   - A new value each run (`run-<epoch>-<random>-<random>`) avoids the "unchanged" answer, whose `seq` would not grow.
   - Following the founder steps (a public page, the setting ticked, a `smoke` slot made with `baseSeq` 0 by a key of the founder's account) gives a page this step passes on.
2. **The link id never appears in output, the repository or a task record: pass.**
   - It is checked against `^[A-Za-z0-9_-]+$` before use and appears only in `state_path`.
   - `fetch` drops curl's own messages, `check` prints no data, and the die/FAIL lines carry only labels. The script has no `set -x`.
   - `state_path` is put back to the smoke page's own path after the step.
   - The test asserts that the link is absent from the output. `git diff origin/main` holds no 26-character id.
3. **Checks pass, under 3 s: pass.** The step makes 3 viewer requests. There is no `scripts/smoke.test.sh`.

**Rollback on a broken page is documented.** MANUAL's "If the step fails" says the deploy rolls back. It lists the causes: setting off, page archived, taken down or deleted, link changed, the `smoke` slot removed, or the product no longer accepting a visitor's change. It also says what to do: fix the page or replace the secret, re-run the deploy, or delete the secret to stop the check.

**The out-of-scope edits are minimal and safe.**
- `scripts/deploy-guard`: one env line mirroring the workflow's smoke step. `scripts/deploy-guard` passes on the repository, and its test passes 583/583. Its other checks are unchanged.
- The proxy in `smoke.test.mjs` only keeps the request body on the request object, so the stand-in for the standing page can read it. It is test-only.

**Tooling rules: met.** The step uses only Bash, curl as `fetch` already uses it, `jq` and `date`, and shellcheck is clean.

## Commands run (results on d545ae5)

- `npx vitest run --project smoke`: 1 file, 55 passed (also 55/55 on 1144f0e).
- `bash scripts/infra-drift-github.test.sh`: 117 passed, 0 failed (108/6 on 1144f0e).
- `bash scripts/deploy-guard.test.sh`: 583 passed, 0 failed. `scripts/deploy-guard`: ok.
- `shellcheck scripts/smoke scripts/deploy-guard scripts/infra-drift-github`: clean.
- `scripts/work-check lint`: 155 tasks ok.

## Blocking findings

None (the round-1 finding is fixed).

## Suggestions (not blocking)

1. MANUAL step 2 could also name the app's own data view as a way to make the `smoke` slot (`writeMyPageState`, T-0157), for the case where no account key is at hand.
2. A board template's script reads its own slots. An extra `smoke` slot is presumably ignored by the board, but a page made only for the smoke avoids the question.
