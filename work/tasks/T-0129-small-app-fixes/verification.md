---
task: T-0129
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: c40c94b85f02be33296ea82d023b2539c4f410c2
verdict: pass-with-notes
---

# T-0129 verification

Round 1. Risk `standard`. I reviewed commit c40c94b, which is one commit on `origin/main` 6a907ce (branch `t-0129-main2`).

How the review went:
- I first did the full review on 6fa7f4a, the same work on the earlier main 0cd29f8.
- `git diff 6fa7f4a~1 6fa7f4a` and `git diff c40c94b~1 c40c94b` are identical.
- The new main adds only T-0128: `scripts/deploy-guard`, its test, one line of `workers/view/README.md` and the T-0128 task files. None of these touch the app, the frame script or the browser tests.
- I re-ran the checks below on c40c94b, after a fresh `npm run build:app`.

How I tested:
- Mutations ran in this worktree on 6fa7f4a. After each one I rebuilt the app, ran the affected browser files, and restored the tree with `git checkout --`.
- I changed no tracked file. The only change left in the worktree is this file. `workers/api/app-dist` is ignored and was rebuilt from the branch source.

## Scope

The diff touches only these files:
- `account.tsx`, `visibility.tsx`, `lib/api.ts` and `lib/comment-view.ts` in `workers/api/app/src`.
- One line in `workers/api/src/page-comments-lib.js`.
- Two browser test files.
- Two paragraphs of `workers/api/README.md`.
- `contract.md` and `result.md` in the task folder.

There is no change to `packages/core`, the store, the viewer, the sign-in pages, governance files, or any policy, sandbox, header or `/_api/` rule.

## Criteria

1. **Each of the four items is done and tested in Chromium: met.**
   - **New pages** (`routes/account.tsx`):
     - It is a `role="radiogroup"` named "Who can see new pages", made of two native radios styled as a segmented control.
     - The current choice is checked and is not disabled. Tab and the arrow keys reach it.
     - On a phone each choice is at least 40 px high and nothing scrolls sideways.
     - The write is the unchanged `send({intent: "new-pages", …})`, which posts the same `POST /_api/account/new-pages`.
     - There is no effect hook and no timer.
     - The test in `restricted-pages.test.mjs` checks the checked state, that the radios are not disabled, that the arrow keys write both ways, the mouse, and the phone heights.
   - **Make-public warning** (`components/visibility.tsx`): only the sentence "Anyone you let edit it changes what they see." is removed. The test asserts that "let edit" is absent from the dialog.
   - **Escape inside the frame:**
     - The frame script (`page-comments-lib.js:301`) posts `{speckPick: "cancel"}` only while its `picking` flag is on.
     - The app accepts it inside the existing `onMessage` in `comment-view.ts`. That handler already returns unless `event.source === frame.contentWindow`, and the new branch sits under `state.mode === "picking"`.
     - A cancel calls `end({note: "", tell: false, error: null})`, which is exactly what the person's own Cancel or Escape does (`store.cancel()`). So a page that forges it can only end a pick and return to reading. A forged pick could already do as much or more.
     - While a note is being written, the frame is not in the document.
     - The chat preview (`page-preview.html`) passes the string to `acceptPick`, which returns null for anything that is not an object, so the preview ignores it.
   - **Too-long note** (`lib/api.ts`):
     - The check is a client-side convenience made before sending. It uses the server's own bounds: 20,480 bytes of the same `JSON.stringify(body)` that is sent, and 4,000 code points, as core's `codePoints` counts.
     - The note stays in the box. The message says what happened and what to do.
     - The server rule is unchanged: `app-react.ts` still applies `MAX_COMMENT_BYTES = 20_480` and answers a bare `403 refused`.
2. **No policy, sandbox attribute, header or `/_api/` rule changes: met.**
   - The changed-file list is above.
   - `scripts/deploy-guard .` reports "ok (2 wrangler config(s))". This includes T-0128's page-policy check from the new main.
3. **Commands: met, with the browser suite run per file.**
   - `npm run check`: pass.
   - `npm run lint:react`: pass.
   - `npx vitest run --project workers`: 45 files, 1265 tests pass.
   - `scripts/work-check lint`: 124 tasks ok.
   - `shellcheck scripts/*`: clean.
   - `bash scripts/deploy-guard.test.sh`: 575 passed, 0 failed.
   - **The two changed browser files** (`restricted-pages.test.mjs`, `app-comment-write-react.test.mjs`): passed 3 times out of 3 on 6fa7f4a and once on c40c94b, 18 of 18 tests each time.
   - **`sdk.test.mjs`**: passed alone twice on 6fa7f4a, and on c40c94b together with the two changed files (36 of 36 tests).
   - **I did not run a full `npm run test:browser`.** The machine was shared and under heavy load (load average 35 to 50).
   - **The two failures the worker reported:**
     - `sdk.test.mjs` failed in `startStack` ("not ready") at stack start-up, and this change touches nothing `sdk.test.mjs` exercises.
     - The existing phone test ("I will." hidden) passed in every one of my runs of its file.
     - I judge both to be failures under load, not caused by this change.
4. **`result.md`: met.** It covers what changed, the screenshot paths under `/tmp/spectral-plane/T-0129/` (New pages card, wide and phone, and the too-long note), and the founder's steps.

The README paragraphs (`workers/api/README.md`, "The app" and the comment write route) match the behaviour.

## Mutations

Each was caught, and the tree passed again once restored:
- **Frame Escape listener removed** from `page-comments-lib.js`: "Escape cancels picking from inside the page's frame too" fails (the hint is still shown).
- **Client size check disabled** in `lib/api.ts`: "says what happened and what to do when a note is too long to save" fails (no message).
- **Checked radio set to `disabled`** in `account.tsx`: "starts as what Account -> New pages says, and the screen changes it" fails.

## Blocking issues

None.

## Suggestions

- **S1.** In `addComment`, the remap of `done.code === "too_large"` after the post never matches. An oversized body comes back as `refused` (403), not `too_large`. It is harmless and could be removed.
- **S2.** The Escape test's comment says "Escape with no picking in progress does nothing either", but the test never presses Escape when not picking. One line (`await frame.locator("#focus-me").focus();`) is not indented.
- **S3.** Each arrow-key press on the radios writes at once, which is normal radio behaviour. A change made during an in-flight write is ignored, and the radio returns to the saved choice without a word. This is minor.
- **S4.** Escape from inside the chat preview's frame still does not cancel a pick there. That was out of scope; it could become a backlog note.

## Not verified

- A full `npm run test:browser` run with all files passing at once.
- CI on the pull request, which is the full check.
- Production: the post-deploy smoke.
