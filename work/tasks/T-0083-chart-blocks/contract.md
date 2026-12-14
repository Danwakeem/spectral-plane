---
id: T-0083
title: The look 0.2.0 with chart building blocks (R-0014 task 1)
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
An agent that links the look gets chart building blocks from plain HTML: stat tiles, a bar list, a share bar, columns, a timeline and a styled inline-SVG line. Founder direction, 2026-12-14 (FDN-052): "some building blocks for charts they can pick up and use". This is R-0014 §8 task 1: a new look version, `@speck/look@0.2.0`; 0.1.0 never changes.

Read `docs/research/R-0014-visuals-in-pages.md` §7 (the blocks, the exact HTML, the words), §8 task 1 and §9; `work/tasks/T-0082-visuals-design/verification.md`, "Corrections the build contracts must carry", items 1 and 2, and the draft in `work/tasks/T-0082-visuals-design/experiment/`; `docs/research/R-0013-default-look.md` §5 and §9. Where the report and the review disagree, the review is right.

Start from how T-0078 shipped 0.1.0 (`work/tasks/T-0078-default-look-build/result.md`): the files under the viewer's SDK directory, the served list, `packages/core/src/sdk.ts` and `look.ts`, the manifest test that freezes 0.1.0, the look steps of `scripts/smoke`, and the look browser test.

## Scope
- **`/_sdk/@speck/look@0.2.0/`**: everything 0.1.0 has, unchanged in effect (the same fonts, licences and hooks; every documented 0.1.0 hook keeps working), plus the chart blocks of R-0014 §7 as CSS only, no script, driven by `data-look` attributes on plain HTML. Numbers and labels are always text in the page, so a block still reads as a plain list with 0.1.0 or with no stylesheet.
- **Review corrections:** the words an agent receives for each block and the snippet must match, and the browser test renders the HTML exactly as the words describe it (the `share` block's "same items as bars" wording produced two legend swatches per part: fix the words or the CSS); twelve columns at 360 pixels must not run their labels together (fix the CSS or lower the stated cap); style `<progress>` as the report proposes.
- **0.1.0 is frozen:** every file under `@speck/look@0.1.0/` stays byte for byte, still served, and its manifest test still passes untouched. Add the same kind of manifest test for 0.2.0.
- **The publish check** accepts the served `@speck/look@0.2.0` files exactly as it accepts 0.1.0's, and nothing wider; a wrong version or file is still refused with an error that gives a right address. The current version is written once in `packages/core` (AP-003).
- **The words** (`LOOK_WORDS`: the MCP instructions and `publish_artifact`'s description): name the 0.2.0 link line for new pages, keep "when you revise a page, keep the look it has", keep T-0081's visuals sentences, and add the chart words of R-0014 §7 as corrected. Keep it as short as the report's about 110 added words; say the attribute names exactly. No new capability (AP-009).
- **Tests:** a browser test in the real two-Worker stack: one fixture page with the 0.2.0 line and every block written exactly as the words give it, in light and dark at 360 and 1,280 pixels under the viewer's real headers: nothing blocked, no sideways scroll, no overlapping labels; the same fixture with the 0.1.0 line and with no stylesheet still shows every label and number. Save screenshots (light and dark, phone and desktop) under `work/tasks/T-0083-chart-blocks/screenshots/` for the founder. `scripts/smoke`: the 0.2.0 files from production (status, media type, the `/_sdk/` headers, the repository's bytes) beside the 0.1.0 step, which stays; one passing and one failing case in the smoke's tests.
- **Docs:** `workers/view/README.md` and `workers/api/README.md`: the blocks with their HTML, that 0.1.0 pages are unaffected, and how a later version is added.
- Out: the viewer's content security policy and every existing route's headers, pictures (`/i/`), any script under `/_sdk/`, `infra/`, `.github/`, governance files.

## Threat model
- What the public viewer serves is a boundary. The only new things served are static files at fixed paths under `/_sdk/@speck/look@0.2.0/`, under the existing `/_sdk/` lock-down. No header or policy of any existing route changes (a test shows it).
- The publish check widens by exactly the served 0.2.0 files: no other package, version, file or path traversal.
- No page changes under its reader: 0.1.0's bytes are identical before and after; 0.2.0's are frozen from this merge.
- The stylesheet has no remote `url()`, no `@import`, no script; fonts load only from its own directory.

## Acceptance criteria
1. A page published over `/mcp` with the 0.2.0 line and the blocks written as the words give them shows them in Chromium under the real headers, light and dark, at 360 and 1,280 pixels, with no sideways scroll, nothing blocked and no overlapping labels; the screenshots exist.
2. The same page with the 0.1.0 line, and with no stylesheet, still shows every label and number.
3. Every 0.1.0 file is byte for byte unchanged and still served; its manifest test is untouched and passes; 0.2.0 has its own.
4. `initialize` and `tools/list` name the 0.2.0 address and the chart words; publishing accepts `look@0.2.0` and `look@0.1.0`, and refuses a wrong version with the right address.
5. `npx tsc --noEmit -p .`, the workers, view and smoke projects, `npm run test:browser` and `scripts/work-check lint` pass. After merge (the executive): the deploy's smoke fetches both looks from production, and one chat agent's page with numbers is added to the result as proof.

## Budget / stopping condition
About 150 tool steps. Stop and report rather than widen: if a block cannot be drawn without script, if the viewer's policy would have to change, or if 0.1.0's files would have to move or change.
Review rounds: 1
