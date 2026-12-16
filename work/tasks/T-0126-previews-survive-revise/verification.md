---
task: T-0126
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: ce9077b95580d576aec1b8c8f6d397a916ac3654
verdict: pass-with-notes
---

# T-0126 verification

Round 1. Risk `boundary`: what the public viewer serves, and how Browser Run (the one product that could charge) is counted.

**What I reviewed.** First, commit 50e4af0 on `origin/main` 6a907ce. Then the rebuilt commit ce9077b on `origin/main` 23c1ca6, which already contains T-0129.

**The rebuilt commit is the same patch, plus my suggestion 1.** I compared `git diff 50e4af0~1 50e4af0` with `git diff ce9077b~1 ce9077b`. The only differences are:
- blob index lines;
- `workers/api/README.md`: the "Versions saved before this task" bullet now describes the slot catch-up, and the "Tests:" bullet lists `test/previews-survive-revise.test.ts`.

`git diff 50e4af0 ce9077b` over the code and tests shows only T-0129's `page-comments-lib.js`.

**How I tested.** I did the full review and mutations on 50e4af0. On ce9077b I re-ran the commands listed under criterion 5. Every mutation was reverted with `git checkout --`. The only change left in the worktree is this file. Browser Run was only ever the stand-in (`workers/api/test/browser-standin.ts`).

## Criteria

1. **A revised public page keeps its picture and tags until the new screenshot, then moves to a new `?v=`; there is none after 24 hours; restricted, taken-down and unknown links are byte-identical: met.**
   - **One SQL fragment in two reads.** `earlierPictureSql` (`workers/api/src/store.ts`) is used in `readLinkedPage` and `readLinkedScreenshot`. It sits inside each read's SELECT, so it is reached only for a row that passes the existing `l.revoked_at IS NULL AND a.visibility IS NULL AND NOT suspended` condition.
   - **The fragment's conditions:**
     - the current version only (`v.version = a.current_version`);
     - only when that version has no screenshot of its own;
     - only within 24 hours of the version being saved;
     - only from an earlier version of the same artifact (`p.artifact_id = a.id AND p.version < v.version`).
   - **The 24-hour comparison is correct.** Both writes to `versions.created_at` use `ctx.now.toISOString()`. No other timestamp format is written anywhere. `strftime('%Y-%m-%dT%H:%M:%fZ','now','-24 hours')` gives the same 24-character form, so comparing the two as strings is a correct time comparison. The tests set `created_at` from D1's own clock, so they won't start failing as dates move.
   - **Byte-identical answers.** The view tests go through both real Workers. For a restricted page, a taken-down page and a suspended owner, they compare page GET, HEAD and `preview.jpg` with the unknown-link answer. A page put back after a take-down regains its picture together with the page.
   - **The viewer change.** `workers/view/src/index.ts` changes only `?v=`, to `pictureVersion ?? version`. This works with an older API, and an older viewer works against the new API.
2. **Rapid revises cost at most one immediate call and one later call; the last version ends with its own picture; a superseded version is never photographed: met.**
   - The per-page condition is in the same guarded `INSERT … WHERE` that counts the call, ANDed onto the existing guard. It can only refuse calls.
   - The test of eight revises shows two calls, for versions 1 and 8. The test of simultaneous asks shows one call.
   - `putScreenshot` keeps a picture only for the current version, and the job picks current versions only.
3. **`screenshot_calls.ms` holds the reported or measured time; the cap counts it; totals and spacing are unchanged; `callsPerOwner` equals `calls`: met.**
   - `calls` is 40, `ms` 360,000, `spacingMs` 10,000 and `callsPerOwner` 40. A test asserts these.
   - Wall-clock time runs from before `quickAction` until the body has been read, so it is never less than the browser time. 15,000 is kept only when the call throws.
   - **How far the day can go over 360,000 ms.** A call is reserved at 15,000 and corrected after it returns. The global 10-second spacing is checked in the same statement, so only about one or two calls can be running at once. The day can therefore pass 360,000 ms by about one call, plus any running call that takes longer than its 15,000 reservation. Reported header times had the same property before this task. Workers Free's own `429` at 600,000 ms stays the hard stop.
4. **Older pages get their slot within a bounded number of runs and are then served with tags: met.**
   - `catchUpPreviewSlots` takes 5 per run. It looks only at current versions of live, public, non-suspended pages whose slot is NULL.
   - Bytes that cannot be read get 0.
   - It makes no browser call, and it runs without the binding.
   - `setPreviewSlot` writes only over a NULL slot.
   - A test shows a page served with tags once its slot is decided.
5. **Commands: met.** On ce9077b:
   - `npm run check`: clean.
   - `npm run lint:react`: clean.
   - `npx vitest run --project workers`: 1273 passed.
   - `--project view`: 437 passed.
   - `scripts/deploy-guard .`: ok.
   - `shellcheck scripts/*`: clean.
   - `scripts/work-check lint`: ok.

   On 50e4af0, which has the same code:
   - `--project smoke --testTimeout=400000`: 199 passed.
   - `npm run test:browser`: 31 files, 338 passed, 3 skipped. This task changes no browser test.
   - `bash scripts/deploy-guard.test.sh`: 575 passed.
6. **`result.md`: met.** It says the binding documents `X-Browser-Ms-Used` and why measured wall-clock time is the fallback, that the real service was not called, what the founder should expect, and the query to read the real times.

### Existing tests the worker changed

These are `preview-slot.test.ts`, `screenshots.test.ts` (two tests) and `preview.test.mjs` ("names the version").
- Each change follows from the contract: the earlier picture now appears for 24 hours, the per-owner share equals the day's calls, and the time recorded is measured.
- The 25-hour "as before" answer was added back as an assertion, and the per-owner limit is still exercised directly.
- No assertion about restricted, taken-down or unknown links was weakened.

### Do the tests bite? (mutations on 50e4af0)

**Caught by a failing test:**
- The same-artifact condition dropped.
- The 24-hour condition dropped.
- The public condition dropped from `readLinkedScreenshot`.
- The per-page guard made always true.
- The visibility condition dropped from `previewSlotCandidates`.
- The measured time replaced by null, or by 1.
- The viewer's `?v=` set back to the served version.
- `callsPerOwner` set back to 10.

**Not caught:**
- `{ oncePerPage: true }` removed from `screenshotAfterWrite`. The full workers suite still passes (S1).
- The `preview_slot IS NULL` guard removed from `setPreviewSlot` (S2).
- `v.version = a.current_version` removed. This affects only a link pinned to an older version. That link would get a picture of the same public artifact, so no boundary opens.
- The own-screenshot-NULL check removed. This mutation is equivalent: the own screenshot takes precedence anyway.

## Blocking issues

None.

## Suggestions

- **S1 (test).** The production write path (`workers/api/src/screenshot.ts`, `screenshotAfterWrite` passing `oncePerPage`) is not covered by any test. The eight-revise test calls `takeScreenshot(…, { oncePerPage: true })` directly. A test that calls `screenshotAfterWrite` with a stub `ExecutionContext` would cover it.
- **S2 (test).** The `preview_slot IS NULL` guard in `setPreviewSlot` is never reached by the tests. A direct store call on a decided version would cover it.
- **S3 (moderation).** Suppose the founder takes a page down, the owner revises it, and the founder puts it back within 24 hours. The picture of the content that was taken down then shows in previews until the new screenshot is stored. This is within the founder's accepted 24 hours, but worth knowing for moderation.
- **S4 (minor).** A slot-0 page (one with its own `og:image`) also serves the earlier picture at `preview.jpg` for 24 hours. This is consistent with the documented rule that `preview.jpg` is served for slot 0 too, and no tag points to it.
- **S5 (cosmetic).** When a call is both over the cap and inside the page's 10 minutes, the outcome reads `page_recent`, not `capped`. Counting is unaffected.

## Not verified

- The real Browser Run: whether `X-Browser-Ms-Used` arrives on the binding's answer, and how long real calls take.
- D1 in production. The 24-hour comparison was checked in workerd's D1 and by reading the code.
- Real link-preview clients such as iMessage.
