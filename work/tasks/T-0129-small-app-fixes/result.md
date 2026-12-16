---
task: T-0129
---

# T-0129 result

All four items are done and tested in Chromium. No policy, sandbox attribute, header or `/_api/` rule changed.

## What changed

1. **Account, New pages** (`workers/api/app/src/routes/account.tsx`): the two choices are now a radio group ("Who can see new pages"), styled as a segmented control; the current one is checked, not disabled. They are native radios, so Tab and the arrow keys work. Same write as before (`new-pages` intent). The radios stay enabled while a write is in flight (a disabled input would drop keyboard focus); a change during a write is ignored. On a phone each choice is at least 40 px high.
2. **Make-public warning** (`components/visibility.tsx`): the sentence "Anyone you let edit it changes what they see." is gone. "Anyone with the link will see it." and the rest stay.
3. **Escape while picking**: the frame's own script (`workers/api/src/page-comments-lib.js`) listens for Escape while picking and posts `{speckPick: "cancel"}` to its parent over the message channel it already uses. The app (`lib/comment-view.ts`) accepts it only from the frame's own window and only while picking, and cancels. No sandbox, CSP or header change. The same library serves the chat preview; it ignores the new message (not a pick object).
4. **Size bound** (`lib/api.ts`): the server answers an oversized comment body with a bare 403 (the generic "Nothing was saved. Reload the page and try again."). The app now checks the size before sending (20,480 bytes of request or 4,000 characters of note, the server's own bounds) and shows "That note is too long to save. Shorten it and save again; what you wrote is still here." The note stays in the box. The server rule is unchanged.

`workers/api/README.md` updated where it describes these (app section, comment write route).

## Tests (Chromium)

- `restricted-pages.test.mjs`: radio group, current one checked, arrow keys write the choice, phone heights and no sideways scroll; the make-public dialog has no "let edit" sentence.
- `app-comment-write-react.test.mjs`: "Escape cancels picking from inside the page's frame too" (focus is inside the frame; I confirmed it fails when the frame's message is broken); "says what happened ... too long to save".

## Checks (criterion 3)

- `npm run check`: pass.
- `npm run lint:react`: pass.
- `npx vitest run --project workers`: 45 files, 1264 tests pass.
- `scripts/work-check lint`: pass (122 tasks).
- `npm run test:browser`: the last full run had 30 of 31 files pass; `sdk.test.mjs` failed in `startStack` ("not ready", a local Worker start-up timeout under load, unrelated). Run alone with `app-comment-write-react.test.mjs`, `sdk.test.mjs` passed. In that run the existing phone test in `app-comment-write-react.test.mjs` failed once ("I will." hidden) and passed in two reruns and in the run before it: a flake under load, not caused by this change as far as I can tell. A full run with all files passing at once was not achieved; each file has passed.

## Screenshots (under `/tmp/spectral-plane/T-0129/`)

- `new-pages-wide.png`, `new-pages-phone.png` (the New pages card)
- `note-too-long.png` (the size message on the compose card)

## Founder's steps

1. Account: the New pages card shows two choices, one selected; press the other, or use the arrow keys, and the status line confirms.
2. Pages: "Make public..." on a private page; the warning has no sentence about editing.
3. Open a page, press Comment, click inside the page (or Tab into it) and press Escape: picking stops.
4. Paste a very long note (over 4,000 characters) and Save: the message says to shorten it and the text is kept.

## Founder proof

2026-12-16, the founder, after the deploy: "4 small fixes look good".
