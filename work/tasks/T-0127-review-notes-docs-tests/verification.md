---
task: T-0127
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 8a2f43ca604a1cf3cf9406a22620316adf279cac
verdict: pass-with-notes
---

# T-0127 verification

Rounds 1 and 2. Risk `standard`. In round 1 I reviewed commit 8f4c622, which is one commit on `origin/main` 303d2aa. I read the whole diff (7 files).

How I tested:
- I ran the two changed workerd test files, then four mutations of product code, one at a time, each reverted with `git checkout --` before the next.
- The only change left in the worktree is this file.
- Scratch folder: `$TMPDIR/spectral-plane/T-0127-review/` (empty).

## Round 2 (head 8a2f43c)

The worker amended the commit. The new head 8a2f43c is still one commit on `origin/main` 303d2aa.
- **Only B1 changed.** `git diff 8f4c6228 8a2f43ca` touches one line: `workers/api/README.md` line 671.
- **The section is restored.** That line is now byte-identical to the "Rollback floor for preview images (R-0005 §7.6)" line on `origin/main` (checked with `diff`).
- **The T-0121 sentence is no longer duplicated.** It appears once, at line 495 where it belongs.
- **Earlier results still hold.** No test or other file changed since round 1, so the round 1 test runs and mutations still apply. `scripts/work-check lint` passes again.

**B1 is fixed. Verdict: pass-with-notes.** The suggestions below remain.

## Blocking finding (round 1, fixed in round 2)

**B1. The README edit broke the "Rollback floor for preview images" paragraph (`workers/api/README.md`, lines 669 to 673).**
- **What happened.** The T-0121 sentence was meant for the forged-pick bullet (line 495), and it is there. A second copy also replaced the bold title `**Rollback floor for preview images (R-0005 §7.6).**`. The new T-0124 paragraph is followed by a stray paragraph. It starts "The first believed pick ends picking, … shown before Save.**" and then runs into the preview-images text.
- **What is wrong now.**
  - The preview-images rollback floor has lost its title.
  - The forged-pick text now sits under the Deploy section.
  - The bold markers are off by one. The `**` after "before Save." closes nothing, and the paragraph's emphasis is inverted.
- **Why it blocks.** This is an existing operator rule that keeps public pages' pictures served (`/i/` and `resolveImage` must not be rolled back). The change damaged it, so existing documentation broke. The task is documentation only, so this is its main output.
- **Fix.** On line 671, replace everything before ` Once a page names a picture someone else added` with `**Rollback floor for preview images (R-0005 §7.6).**`. Keep the T-0124 paragraph and the line-495 sentence as they are.

## Criteria

1. **Each note done or listed with a reason: met, apart from B1.**
   - **T-0125 S1.** The planet sentence is gone from the hop bullet. The rest of the bullet matches `waitingPage` in `src/app.ts`: skeleton, Continue link shown after a CSS delay, no script, no timer.
   - **T-0125 S2.** The `<style` match has the `i` flag. The style's content is pinned to `SKELETON_CSS`, imported from `src/app-style`, which `app-react.ts` line 122 uses.
   - **T-0123 S1.** There is a new test. Its premise holds: an old session 5 days from its end is inside the window of under 29 days.
   - **T-0123 S3.** The test now compares the page byte for byte with `waitingPage("Signing you in", "/pages")` and checks `not.toContain("/authorize")`. These are both options the T-0123 reviewer suggested.
   - **T-0124 S1.** A "Rollback floor for restricted pages" paragraph is added. It is accurate, but see B1 for the text placed after it.
   - **T-0124 S7.** The README now names the ten-minute job. This is true: `catchUpOneScreenshot` uses `screenshotCandidates` and runs on `FREQUENT_CRON` `*/10`. The restricted condition is in the store query that both jobs share.
   - **T-0119, comment.** The new comment describes what the next lines check: `shellViolations()` on `/pages`.
   - **T-0119, README.** An unknown frame address returns `null` from `frameRoute`, which gives the app's not-found answer. Its header set has `frame-ancestors 'none'`, so "an error or stays blank" is correct.
   - **T-0121.** The sentence is added at line 495 as asked. The duplicate is B1.
   - **Stale `/keys` wording.**
     - `infra/MANUAL.md`: `/next/pages` is now `/pages`. Only that word changed.
     - Root `README.md`: 38 lines, no `/keys` or `/next/`.
     - `workers/api/README.md`: every remaining `/keys` and `/next/…` mention describes the redirects, `POST /keys`, or history. Each is true of the code.
   - **Notes left undone.** These are listed in `result.md` with a reason.
2. **The tests fail when what they guard is broken: met.** I ran these mutations:
   - **Removed the `getSetCookie().some(...)` clause in `renewed`.** The new `allow.test.ts` test fails. The other 21 tests pass.
   - **Made the sign-in callback wait on `/pages?x=1` instead of `/pages`.** The byte-for-byte assertion fails.
   - **Replaced `${SKELETON_CSS}` with `x` in the shell.** The `app-react.test.ts` shell test fails.
   - **Upper-cased the shell's `<style` tag.** The same test fails.
3. **Checks: the ones I ran pass.**
   - `npx vitest run --project workers` on `allow.test.ts` and `app-react.test.ts`: 2 files, 38 tests passed.
   - `scripts/work-check lint`: 122 tasks ok.
   - `shellcheck scripts/*`: clean.
   - I did not rerun the full workers suite, `npm run check` or `npm run test:browser`. The browser test changed only by a comment.
4. **`result.md` lists the changes note by note: met.** It does not mention B1, because the worker did not notice it.

**Scope.** `git diff --name-only origin/main HEAD` contains no `src/` path. The changes are two docs, two workerd test files, one comment in a browser test, and this task's files. No governance file and no `infra/*.tf` changed.

## Suggestions

- **S1.** The byte-for-byte check compares the callback with `waitingPage` itself. A stray element added inside `waitingPage` would not be caught by that line. Today the `not.toContain("/authorize")` line and the fixed-string checks cover the likely case, so no change is needed.
- **S2.** The contract placed `/keys` wording "near lines 154 and 330" of `README.md`, which has 38 lines. The worker checked all READMEs and found nothing stale. The executive may want to confirm which file the original note meant.
