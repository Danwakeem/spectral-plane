---
task: T-0195
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 18a83f034875341c94b505bffc06e940ad24f973
verdict: pass-with-notes
---

# T-0195 independent review

Reviewed `2e99550` on `t-0195-tooling-notes`, rebased onto `origin/main` = `26859a5`. `node_modules/@spectral/{api,core,view}` are symlinks into this worktree.

## What I ran

| Command | Result |
| --- | --- |
| `scripts/deploy-guard` (as `deploy.yml` step `checks` and `work-check.yml` run it, from the repository root, no arguments) | `deploy-guard: ok (2 wrangler config(s))`, exit 0 |
| `bash scripts/deploy-guard.test.sh` | 587 passed, 0 failed |
| `bash scripts/clean-scratch.test.sh` (branch) | 48 passed, 3 failed |
| `bash scripts/clean-scratch.test.sh` (`origin/main`'s script and test, scratch copy) | 41 passed, 3 failed: the same three |
| `npx vitest run --project smoke` | 55 passed (1 file) |
| `npx vitest run --project workers` | 58 files, 1526 passed, 0 failed (no `images.test.ts` timeout this time) |
| `npm run build:app`, then `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/no-sideways-scroll-react.test.mjs` | 24 passed, 30.6 s |
| Widened-expansion probes on a scratch copy of HEAD (`git archive`) | 6 of 6 refused; details below |
| Hostile names against `scripts/clean-scratch` with a scratch `TMPDIR` | all refused, nothing removed |

`git diff origin/main...HEAD --stat`: 11 files: `scripts/{smoke,deploy-guard,deploy-guard.test.sh,clean-scratch,clean-scratch.test.sh}`, `workers/api/smoke-test/smoke.test.mjs`, `workers/api/test/screenshots.test.ts`, `workers/view/browser-test/no-sideways-scroll-react.test.mjs`, `workers/api/README.md` (doc), the contract and result. No product code, no `package.json`/lockfile change (no new dependency), no governance file (`AGENTS.md`, `.opencode/**`, `opencode.jsonc`, `.claude/**`), workflow or `infra/` touched.

## Item 1: `scripts/smoke` wording — done

Every `+`/`-` line of the smoke diff that is not a comment is one of two strings: the `die` message and the `echo` of the 413 branch. Conditions (`[ "$status" = none ]`, `5??`, `413 && jq …`, `SMOKE_EXPECT_IMAGE_SHRINK`), order and the `else` checks are byte-identical. The passing-case line in `smoke.test.mjs` was updated to the new echo; 55 smoke tests pass.

Truth of the words: `IMAGE_SHRINK = { on: true }` (`workers/api/src/images.ts:38`) and `workers/api/wrangler.jsonc` binds `IMAGES`, so with the code as merged a "too large" refusal of the photo means the shrinker did not give a usable result (Images refused, allowance used up, or could not read it): "Images did not answer" is a fair summary. The success branch says nothing about the flag. Both reachable cases are described truthfully for the code as it is. See suggestion S1 for the day the flag is turned off.

## Item 2: `scripts/deploy-guard` expansions — done

(a) Passes on the repository as it is, run as CI runs it (exit 0 above).

(b) On a scratch copy, each widened form was refused with the matching message:
- `security-headers.ts`: sdk → `"*"`, state → `"https:"`, image → `artifactOrigin + "/"`: refused (`the sdk/state/image expansion must be exactly: …`).
- `header-constants.ts`: `"{sdk} *"`, `"{state} https:"`, `"{images} data: *"`: refused (`the sdk/state/image placeholder must be exactly: …`).

(c) False positives: the six new `need_line`s are exact copies of the current lines (`grep -cxF` = 1 each on HEAD); they can only refuse a deploy if those lines are reformatted or changed, which is the intent. No legitimate current configuration is refused.

(d) `deploy-guard.test.sh`: 587 passed, with 3 widened-expansion cases and 1 widened-placeholder case, `EXPECTED_CHECKS` raised to 587.

`packages/core/src/preview-policy.ts`: it imports the same pinned constants from `workers/view/src/header-constants.ts` and repeats the same three `replaceAll`s for the chat preview. It is not what the public viewer serves (that is `security-headers.ts`, now pinned), the guard has no fixture for it, and the contract's own boundary is "a deploy whose policy widens". I judge it a fair limit, not an unmet item: the viewer's live-page policy, the one the "what the public viewer serves" boundary is about, is pinned in all three forms. Suggestion S3.

## Item 3: revise screenshot test — done

`workers/api/test/screenshots.test.ts`, "counts a revise's screenshot once…": the browser is `standIn()` from `./browser-standin` (bound via `asBinding`), never Browser Run. It publishes, revises over HTTP, waits on the execution context, then asserts `screenshot_calls` is exactly `[[1,"stored"],[2,"stored"]]`: a revise not counted gives one row and fails; counted twice gives three rows and fails. A further `takeScreenshot` of the shot version must leave `browser.calls` at 2 and rows at 2. Passes in the full workers run.

## Item 4: many-pins case — done

New describe "many pinned pages at 390 wide": publishes 8 more pages, pins them one by one (waiting for each tile), then asserts the `[data-pinned-strip]` list (`overflow-x-auto` in `pinned-strip.tsx`) has `scrollWidth > clientWidth + 50` — it really overflows — and runs the file's existing `noSideways` (no element past the screen, `documentElement.scrollWidth` equals the width) and `cannotPan`. Passes. The test itself took 1.0 s; its `beforeAll` (8 publishes, a new context) is not timed separately; the whole file ran in 30.6 s. The worker's "about +10 s" is under the 15 s that would need a justification either way.

## Item 5: `scripts/clean-scratch` — done

The only logic change is the regex `^T-[0-9]{4}(-review)?$`; the path is still `$base/$1` with the same symlink, folder and `cd -P` checks. With a scratch `TMPDIR`, these were all refused with the usage message and removed nothing: `T-0001-review/../x`, `T-0001-review ` (trailing space), ` T-0001-review`, `T-0001-reviewx`, `../T-0001-review`, `T-0001-review/..`, `$'T-0001-review\n'`, two arguments. A symlink `spectral-plane/T-0001-review` pointing to an outside folder was refused (`refusing a symbolic link`) and the outside folder and its file were kept. The 3 test failures ("a locked base folder…", "…cannot be searched…", "the task under a locked base folder is kept") fail identically on `origin/main`'s script and test (41 passed, 3 failed): root ignores the folder mode here. Pre-existing, environmental.

## Blockers

None.

## Suggestions (non-blocking)

- S1. The smoke's 413 wording asserts "IMAGE_SHRINK being on in the product". If the flag is turned off again (the comment in `images.ts` calls it a one-line PR), that sentence becomes false while the step still passes. Wording neutral to the flag ("not made small by Images; refused as too large") would not go stale.
- S2. `need_line` checks that exactly one line equals the pinned one, not that nothing else rewrites the placeholder. On a scratch copy, adding `      .replaceAll("{sdk}", "*")` before the pinned sdk line passes the guard (the earlier call wins). The favicon pins had the same shape before this task; pinning the whole `secure()` body (as the guard already does for the handler's `return`s) would close it.
- S3. If the chat preview's policy should be held too, the guard could pin the three `replaceAll` lines in `packages/core/src/preview-policy.ts` the same way.

## Note from the executive

Main moved (#249, #250, #251) after the review, so the task's commits were replayed onto `origin/main` at `fa83ff7` with no conflict. The reviewed commit `2e99550` is `18a83f034875341c94b505bffc06e940ad24f973` here, and `reviewed_head` names it. Re-run on the replayed tree: `npm run build:app`, `npm run check`, `scripts/deploy-guard` (ok), `deploy-guard.test.sh` (587 passed), the smoke project (55 passed), `workers/api/test/screenshots.test.ts` (26 passed) and the browser file `no-sideways-scroll-react` (24 passed).
