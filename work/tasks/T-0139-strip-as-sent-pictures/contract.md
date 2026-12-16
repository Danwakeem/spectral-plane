---
id: T-0139
title: A picture stored as sent keeps no location data either
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017, AP-025]
risk: boundary
---

## Objective
Since T-0136 and T-0137 every picture the shrinker returns is stripped of metadata (`stripJpegMetadata`, `stripPngMetadata` in `packages/core`). A picture that is stored without the shrinker (Images does not answer, the allowance is used up, `IMAGE_SHRINK` is off, or the caller has no shrinker) is still stored byte for byte, so a photo's GPS, thumbnail or a second appended image would be public with the page.

The founder, 2026-12-16: "Yes, strip location data from as-sent pictures too".

Read first: `AGENTS.md`; `packages/core/src/capabilities.ts` around `shrunk()` and every place a picture's bytes are stored (added by bytes, added by address `imageUrl`, a preview image); `packages/core/src/jpeg.ts`, `png.ts`; `scripts/smoke`, the image steps (about lines 1040 to 1200); `workers/api/README.md`, the pictures section.

This worktree starts from pull request #186's head (T-0137), which is not merged yet; build on it.

## Scope
- **Every picture a caller adds is stripped before it is stored**, whichever way it comes (bytes or address, page picture or preview image) and whether or not the shrinker ran: JPEG through `stripJpegMetadata`, PNG through `stripPngMetadata`. One place in the capability, so no path can skip it (AP-009). If other formats can be stored today, say which in `result.md` and whether they can carry location; do not add formats.
- **Order:** validate as today (signature, size limits on what was sent), then shrink if that applies, then strip, then store. The strip never makes a picture larger in a way that matters and never rejects one: bytes it cannot walk are stored unchanged, as today. A picture's address, de-duplication and any recorded size or hash are of the bytes stored. Say in `result.md` what, if anything, changes for a caller who adds the same picture twice.
- **Screenshots we take ourselves** (Browser Run) are not a caller's picture: leave them.
- **Smoke:** the "small photo" step can now be judged always (a small JPEG with GPS must be served without it whether or not Images answered); make it fail the smoke when GPS survives. Keep the existing steps that compare bytes for pictures that hold no metadata ("the bytes added"), and check they still hold: a picture with nothing to remove is stored exactly as sent. Add the passing and failing case to `workers/api/smoke-test/smoke.test.mjs` as that file does for other steps.
- **Docs:** `workers/api/README.md` and comments that say a picture is stored "as sent" or "keeps its location data" now say: stored as sent except that metadata is removed (what goes, what stays: orientation, colour profile).
- **Tool descriptions:** if the MCP or HTTP descriptions tell an agent to strip location itself before adding a picture, update them; keep any wording budget tests passing.
- No call to Cloudflare Images in tests, nothing activated, no new dependency, no timers.

## Threat model
- **What is protected:** what the public viewer serves: no location, hidden second image or stale thumbnail in any picture a caller added.
- **A path that skips the strip:** every storing path goes through the one place; a test per path (bytes, address, preview image; shrinker absent, shrinker failing) proves it.
- **Crafted input:** the strip functions already return unwalkable input unchanged and never throw (T-0136/T-0137 reviews, fuzzed); this task must not add a path where a throw becomes a 500.
- **Existing pictures:** pictures stored before this change are not rewritten. Say so in `result.md` and, as a decision for the founder, whether a one-time pass over stored pictures is wanted (not built here).

## Acceptance criteria
1. A JPEG or PNG with GPS, text or trailing data, added by bytes or by address, as a page picture or a preview image, with Images answering or not, is served without that data and draws the same (orientation and colour profile kept).
2. A picture with nothing to remove is stored exactly as sent.
3. The smoke's small-photo step judges; its passing and failing cases are in the smoke tests.
4. `npm run check`, `npx vitest run --project workers`, `npx vitest run --project smoke --testTimeout=400000`, `shellcheck scripts/smoke`, `scripts/work-check lint` pass.

## Budget / stopping condition
About 70 tool steps. Stop and report if stripping changes a picture's address in a way that breaks pages already published, or if a size limit would have to change.
Review rounds: 2
