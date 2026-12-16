---
id: T-0126
title: Link previews that survive a revise, one screenshot per page, measured browser time, and a catch-up for older pages
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
The founder, 2026-12-16: shared an older page in iMessage and saw no picture; revised it and still saw none ("This page still hasn't generated a preview image"). What production showed:
- Versions saved before T-0112 have `preview_slot` NULL, so no preview tag is ever added for them, though their screenshot exists.
- A revise makes a new version, which has no screenshot until one is taken; until then `preview.jpg` answers 404 and no tag is added. The page lost the preview it had.
- The account's 10 screenshots for the day (`SCREENSHOT_CAP.callsPerOwner`) were used up, five of them by one page republished five times in twelve minutes, so the revised page gets no screenshot until the next UTC day.
- Every row of `screenshot_calls` holds exactly 15,000 ms: the assumed figure, because the call's answer never told us the browser time. We do not know the real use.

The founder then approved four changes ("Go ahead with the screenshot changes 1 to 4"): keep the previous picture until the new one is ready; one screenshot per page rather than one per revise; measure the real browser time; drop the per-account limit while there is one user, keeping the daily total. This task builds those and the catch-up for older pages.

Read first: `AGENTS.md` (the Browser Run rule); `infra/MANUAL.md`, "Browser Run"; `workers/api/src/screenshot.ts`; in `packages/core/src/capabilities.ts`: `SCREENSHOT_CAP`, `takeScreenshot`, `screenshotAfterWrite`, the ten-minute and nightly jobs, `viewPage`, `viewPreview`; `packages/core/src/preview-slot.ts`, `preview-tags.ts`; the store's `readLinkedPage`, `readLinkedScreenshot`, `screenshotCandidates`, `screenshotTargetOf`; `workers/view/src/index.ts` where it adds the tags and serves `preview.jpg`; `workers/api/test/browser-standin.ts`; R-0018 §7 and §8.2 only.

## Scope
1. **Keep the previous picture.** When a live, public page's current version has no screenshot of its own, `preview.jpg` serves the newest stored screenshot of an earlier version of the same page, and the preview tags are added as if it had one (subject to the current version's `preview_slot`, as today). The `?v=` in the tag is the version the picture was taken of, so the address changes when the new picture arrives. Limits, all in the store's read: only the same artifact; only while the page is live and public (a taken-down or restricted page serves nothing, exactly as today, byte for byte with an unknown link); and only for 24 hours after the current version was saved, after which it is 404 and no tag, as today. A page whose own `og:image` is its preview is untouched. Say in the README that for up to 24 hours after a revise the preview picture may show the earlier version.
2. **One screenshot per page, not per revise.** A write still asks for a screenshot at once, but only if no screenshot call was made for that page in the last 10 minutes (decided in the same guarded statement that counts the call, not by a read then a write); otherwise nothing is called and the ten-minute job takes the latest version later. The job never photographs a version that is no longer current. Show with a test that eight revises in a row cost at most two calls and the last version ends with a picture once the job has run.
3. **Measure the browser time.** Find out what the `BROWSER` binding's answer really carries (read the installed types and Cloudflare's documentation for `quickAction`; do not call the real service). If it gives the browser time, record it. If it does not, record the measured wall-clock time of the call (which is never less than the browser time) instead of the assumed 15,000 ms, and keep 15,000 only for a call that never returned. Count the cap on what is recorded. Say in `result.md` which of the two it is, and what to look at in `screenshot_calls` after the deploy to see real numbers.
4. **The per-account limit.** Set `callsPerOwner` equal to `calls` (the mechanism stays; one constant changes). The daily totals (`calls: 40`, `ms: 360_000`) and the spacing do **not** change in this task: they are what keeps the product inside the free allowance, and a new total is the founder's to confirm once real times are known. Note in `infra/MANUAL.md` that the per-account share must be judged again before other people are invited (R-0020 B4).
5. **Catch-up for older pages.** Current versions with `preview_slot` NULL get it decided by `previewSlotOf`, a few per run of the ten-minute job (bounded per run; no Browser Run call is involved), until none are left. Only the current version of a live page; the rule that a slot is decided from the version's own bytes and never when served stays true. A version whose bytes cannot be read is given 0 and not tried again.
6. **Tests:** workerd, with the stand-in only: each rule above, including that a restricted page (T-0124) and a taken-down page serve no earlier picture and no tag, that the 24-hour limit holds, that the earlier picture is never another artifact's, that the cap still refuses at the totals, and that no call is made within the spacing. `workers/view` tests for what the viewer serves in the new case (existing ones unchanged). Smoke: publish, wait for no picture is not possible there (no Browser Run in smoke), so add only what can be checked without a screenshot; one passing and one failing case for any step added.
7. **Docs:** `workers/api/README.md`, `workers/view/README.md` where it says what `preview.jpg` answers, `infra/MANUAL.md` (the cap line).
8. **Out of scope:** changing the daily totals; any other image product; `IMAGE_SHRINK`; governance files; `infra/` other than `MANUAL.md`.

## Threat model
Two boundaries. **What the public viewer serves:** the earlier picture is a rendering of a superseded version of a public page. It must never be served for a restricted or taken-down page, for another artifact, or past 24 hours; a person who revised a page to remove something sees the old picture in previews for up to that long, which the README must say. Nothing about a restricted or taken-down page may become distinguishable from an unknown link through `preview.jpg` or the tags. **The one product that could charge:** every Browser Run call stays counted in D1 before it is made; the daily totals do not rise; no test, local run or smoke calls it; recording measured time must never count less than the real browser time (wall-clock is an upper bound; a missing figure falls back to 15,000). The binding stays exactly `{"binding": "BROWSER"}` (`scripts/deploy-guard`).

## Acceptance criteria
1. A public page with a screenshot, once revised, keeps a preview picture and its tags until the new screenshot is stored, then serves the new one at a new `?v=`; after 24 hours without a new one it serves none. Restricted, taken-down and unknown links are byte-identical to today. Tested in workerd and through the viewer.
2. Rapid revises of one page cost at most one immediate call and one later call, and the latest version ends with its own picture; a superseded version is never photographed. Tested.
3. `screenshot_calls.ms` holds the reported or measured time, never an invented smaller one; the cap counts it; the totals and spacing are unchanged; `callsPerOwner` equals `calls`. Tested with the stand-in.
4. An older page whose current version has `preview_slot` NULL gets its slot within a bounded number of job runs and is then served with tags if it has a picture. Tested.
5. `npm run check`, `npx vitest run --project workers`, `--project view`, `--project smoke`, `npm run test:browser`, `bash scripts/deploy-guard.test.sh`, `shellcheck scripts/*` and `scripts/work-check lint` pass.
6. `result.md`: what was built, what the binding reports, what was not verified (the real service), and for the founder: what to expect (a revised page keeps its picture; older pages get one within the hour after deploy, if they have a screenshot), and how to read the real browser time afterwards.

## Budget / stopping condition
About 250 tool steps. Stop and report if keeping the earlier picture cannot be done without changing a byte of what a restricted, taken-down or unknown link answers, if any change would raise a daily total or let a call go uncounted, or if measuring needs a call to the real service from a test.
Review rounds: 2
