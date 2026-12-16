# T-0126 result

## What was built
- **Keep the previous picture** (`workers/api/src/store.ts`, `readLinkedPage` and `readLinkedScreenshot`, one shared SQL piece `earlierPictureSql`). Only for the page's current version, only when it has no screenshot, only within 24 hours of the version being saved, only from the same artifact, and only inside the existing live-and-public condition, so a restricted, taken-down or suspended page answers as before (unknown link, byte for byte). `readLinkedPage` now also returns `pictureVersion`; the viewer puts it in `?v=` (falls back to the served version if an older API does not send it). A page with its own `og:image` has slot 0 and is untouched. README notes for 24 hours of the earlier picture are in `workers/api/README.md` and `workers/view/README.md`.
- **One screenshot per page** (`reserveScreenshot`, `takeScreenshot(..., { oncePerPage })`, `SCREENSHOT_CAP.pageSpacingMs` = 600,000). A write (`screenshotAfterWrite`) asks with `oncePerPage`; the same guarded `INSERT ... WHERE` that counts the call also refuses it if a call for that page was counted in the last 10 minutes (new outcome `page_recent`, nothing counted, nothing called). The ten-minute job does not use that rule, takes the current version only, and so photographs the latest version later.
- **Measured browser time** (`browserShooter` in `workers/api/src/screenshot.ts`): see below.
- **`callsPerOwner` is now 40, equal to `calls`.** Daily totals (`calls: 40`, `ms: 360_000`) and the 10-second spacing are unchanged. Note in `infra/MANUAL.md` that the per-account share is to be judged again before others are invited (R-0020 B4).
- **Catch-up of older pages** (`catchUpPreviewSlots` in core, store `previewSlotCandidates` / `setPreviewSlot`): up to 5 per run of the ten-minute job, current versions of live public pages with `preview_slot` NULL, decided by `previewSlotOf` on the version's own bytes (unreadable bytes get 0); runs also with no `BROWSER` binding and calls nothing. `setPreviewSlot` never overwrites a decided slot. No migration needed.
- The `BROWSER` binding is unchanged (`{"binding": "BROWSER"}`); no `wrangler.jsonc`, `infra/` (other than `MANUAL.md`) or governance file was touched.

## What the binding reports
`@cloudflare/workers-types` 5.20261201.1 documents, for `quickAction("screenshot", ...)`: header `X-Browser-Ms-Used`, "Browser time consumed in milliseconds (set when status < 500)". The code from T-0110 already read it, but every production row holds exactly 15,000, so in production the header either does not arrive on the binding's answer or is not in the form the code accepted. I could not tell which without calling the real service (not done). So:
- If the header is present, it is recorded (now also when it is a decimal such as `2500.4`, rounded up).
- If it is absent or not a number, the **measured wall-clock time of the call** (start of `quickAction` until the body is read, minimum 1 ms) is recorded instead. That is never less than the browser time.
- 15,000 ms stays only for a call that never returned (it threw), as reserved. The cap counts what is recorded.
So after the deploy the figure is "reported" if the header exists, otherwise "measured wall-clock"; the table cannot say which, but see below.

## For the founder
- A revised page keeps its preview picture (and its tags) while the new screenshot is made; the address changes when the new picture arrives. For up to 24 hours after a revise, a link preview may still show the earlier version's picture; after 24 hours without a new one there is none.
- Older pages (saved before link previews) get their preview slot within the hour after the deploy (5 per ten minutes), and show a preview if they have a screenshot.
- Rapid revises of one page now cost at most one call at once and one later call from the ten-minute job.
- To read the real browser time after the deploy: `SELECT id, created_at, version, ms, outcome FROM screenshot_calls ORDER BY id DESC LIMIT 20;` in D1. New rows with `ms` that are not 15,000 and differ from each other (typically 1,000 to 8,000) are the real figures. If they are all close to the spacing of the whole call with round-looking variation, the header is absent and these are wall-clock values (an upper bound). Only a `failed` row from a call that threw keeps 15,000. A new daily total is the founder's to set once these are known.

## Tests
- `workers/api/test/previews-survive-revise.test.ts` (new, workerd, stand-in only): eight revises cost 2 calls and only versions 1 and 8 are photographed; the page window of 10 minutes (and that other pages are not held by it, and calls made at the same moment make one); reported, decimal, wall-clock and thrown times; the cap counts the recorded time and ends the day at 360,000 ms; the earlier picture is the same artifact's, absent when restricted or taken down (equal to an unknown link), inside 23 hours and gone at 25; slot catch-up (5 per run, bounded, only live current versions, unreadable gets 0, never overwritten, works without the binding) and tags appear after it.
- `workers/view/test/preview.test.mjs`: new group through both real Workers (earlier picture and tags at the old `?v=`, new picture at a new `?v=`, none after 24 hours, own-picture and NULL-slot pages untouched, never another page's, restricted/taken-down/suspended equal to an unknown link for page, HEAD and `preview.jpg`).
- Existing tests touched, because they asserted exactly what this task changes: `preview-slot.test.ts` ("serves a version saved before the column existed", the revised version now keeps the earlier picture for 24 hours and then none); `preview.test.mjs` "names the version" (version 2 now keeps version 1's picture until its own arrives); `screenshots.test.ts` "stops one owner at 10 calls a day" (now: per-owner share equals the day's 40, the mechanism still refuses at a smaller share asked directly) and the "counts 15,000 ms when the header is absent" case (now the measured time; 15,000 only for a throw). No assertion about restricted, taken-down or unknown links was weakened.
- Smoke: no step added; nothing about this feature can be checked there without a screenshot (smoke never calls Browser Run).

## Not verified
- The real Browser Run: whether `X-Browser-Ms-Used` arrives on the binding's answer, the real time a call takes, and the JPEG size. Nothing here called it.
- That D1's `strftime('now')` and the stored `created_at` (JS ISO strings) compare as intended in production: they have the same format, and the tests use D1 in workerd, but production was not checked.
- The 24-hour limit uses D1's clock, not the Worker's.

## Founder proof

2026-12-16, the founder, after the deploy: "I see the preview when sharing in iMessage". Production after the deploy: three calls recorded 3,455 ms, 2,443 ms and 3,610 ms (reported or measured, not the assumed 15,000).
