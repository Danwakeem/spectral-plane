---
id: T-0084
title: A page may show the pictures an agent added to it (R-0014 task 2)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
A page shows a picture an agent uploaded: `<img src="/i/<imageId>">`. Today the viewer's policy blocks it. Founder decision, 2026-12-14 (FDN-053): **V1: a**, pages may show `/i/` pictures; pictures from any other site stay blocked. This is R-0014 §8 task 2: the one policy change and its proof. Uploads are unchanged (PNG or JPEG, at most 500,000 bytes); making pictures small is the next task.

Read `docs/research/R-0014-visuals-in-pages.md` §1, §2 and §8 task 2; `work/tasks/T-0082-visuals-design/verification.md`, "Corrections the build contracts must carry", items 4 and 5. Where the report and the review disagree, the review is right.

Start from `workers/view/src/header-constants.ts` and `withSecurityHeaders` in `workers/view/src/index.ts`, `workers/view/browser-test/images.test.mjs` and the isolation tests, `scripts/smoke` (the header-set and preview-image steps), `LOOK_WORDS` in `packages/core/src/look.ts`, and the description of `add_preview_image` in `workers/api/src/mcp.ts`.

## Scope
- **The policy:** `img-src data: blob: {sdk}` becomes `img-src data: blob: {sdk} {images}`, where `{images}` is `<ARTIFACT_ORIGIN>/i/`, filled as `{sdk}` and `{state}` are. Nothing else in any route's header set moves. `/i/` keeps matching exactly one path segment, never redirects, serves only the two image types with `nosniff`, and stays `no-store` (a cached picture would outlive a take-down).
- **Every copy of the old string** changes with it (review correction 5): the smoke, the browser tests, `scripts/deploy-guard.test.sh`, `workers/view/test/view.test.mjs`, the `before-images` fixture, and any other place a search for the old `img-src` value finds. Do not weaken a test: where a test asserted "a page cannot load `/i/`", it now asserts "a page can load `/i/` and nothing else new".
- **The words agents receive:** in `LOOK_WORDS`, replace "a preview image address (/i/...) does not show inside it" with the truth after this change: a picture added with `add_preview_image` shows in the page as `<img src="/i/<imageId>" alt="…">` (give `width` and `height`), pictures from other sites still do not load. In `add_preview_image`'s description say the same, that the picture should be added to the page that shows it (so they go down together), and that removing the `<img>` from the page does not remove the picture: it stays at its address until the page is taken down (review correction 4). Keep it short. No rename of the tool and no new capability in this task (AP-009; the rename belongs to task 3).
- **Tests:** in the real two-Worker stack in Chromium: a page shows its own picture under the real headers; after a take-down the picture is a 404 on the next request, also inside another page that shows it, and a put-back restores it; a page still cannot load a picture from another site, cannot read `/i/` bytes through a canvas (the canvas is tainted), and cannot reach `/a/` or the API (the isolation tests with their control pages). `scripts/smoke`: on production, publish a page, add a picture, revise the page to show it, and check the page's policy names the `/i/` source and the picture answers; one passing and one failing case in the smoke's tests.
- **Docs:** `workers/view/README.md` (the policy, what it opens, the rules `/i/` must keep) and `workers/api/README.md` ("Preview images": how to show a picture in a page; removing the `<img>` does not remove the picture).
- Out: upload size, formats, compression, limits per page or day, renaming the tool, fetching a picture by address, the look's frozen files, `infra/`, `.github/`, governance files.

## Threat model
- What the public viewer serves is a boundary. The header set of every route differs from before by exactly one `img-src` source, on our own origin; "any site" stays out.
- A sandboxed page gains only: a `GET` to `/i/<one segment>` on our own viewer, with no cookie and no key; knowing whether an address it already holds is live. It cannot read picture bytes, and cannot load `/i/` as script, style, font or frame.
- Take-down, put-back, suspension and the founder's reach cover a page's pictures as before: `readImage` checks on every request, answers are `no-store`. A picture follows its own page, not the page that shows it.
- Publish keys are untouched: adding a picture needs a key that may act on the page.
- `/i/` never redirects, so the policy's path cannot be bypassed.

## Acceptance criteria
1. A page with `<img src="/i/<id>">` of its own picture shows it in Chromium under the real headers; the smoke proves the same on production after the deploy.
2. Taking the page down makes the picture a 404 on the next request, inside another page too; putting it back restores it.
3. A page still cannot load a picture from another site, cannot read `/i/` bytes through a canvas, and cannot reach `/a/` or the API.
4. Every route's header set differs from before only by the one `img-src` source (a test compares them); `/i/` never redirects.
5. The MCP instructions, `add_preview_image`'s description and both READMEs say how to show a picture in a page and that removing the `<img>` does not remove the picture. `npx tsc --noEmit -p .`, the workers, view and smoke projects, `npm run test:browser`, `bash scripts/deploy-guard.test.sh` and `scripts/work-check lint` pass.

## Budget / stopping condition
About 120 tool steps. Stop and report rather than widen: if a second header or route would have to change, if `/i/` would have to redirect or be cached, or if the canvas read is not blocked in Chromium.
Review rounds: 1
