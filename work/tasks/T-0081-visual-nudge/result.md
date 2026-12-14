---
task: T-0081
author: worker
---

## Summary
- `packages/core/src/look.ts`: `LOOK_WORDS` now also tells agents that a page cannot load pictures, fonts or scripts from other sites, that a preview image address does not show inside a page, and to use inline SVG, CSS shapes and gradients and small `data:` images, with a chart or diagram wherever there are numbers, rankings, dates or steps. The default-look sentence stays, and now says: link the look and add only the few rules the visuals need. About 640 characters were added. `mcp.ts` is unchanged: it passes `LOOK_WORDS` through as `instructions` and in `publish_artifact`'s description. `revise_artifact`'s description does not carry the look words, so it is unchanged.
- `workers/api/test/look.test.ts` pins the new sentences in both places. `workers/api/README.md` describes them.
- Review notes from T-0080: (1) `signIn` in `capabilities.ts` also requires a safe integer for a GitHub subject, with one test in `sign-in.test.ts` (subject `9007199254740993` is refused with `invalid_request`, no identity and no account made); (2) the README back-fill gap line is reworded as the note asks; (3) `infra/MANUAL.md` gains `EMAIL_MATCH_KEY` and its command beside `GITHUB_CLIENT_SECRET`.

## Final agent-facing wording (appended to the existing default-look words)
Added to the default-look sentences (before "If they asked for a style"): "With no style asked for, link the look and add only the few rules your visuals need, not a whole stylesheet of your own."

Added at the end, after "When you revise a page, keep the look it has.":

> Make the page visual. A page cannot load pictures, fonts or scripts from other sites, and a preview image address (/i/...) does not show inside it, so never link them. Use what does load: inline SVG (charts, diagrams, timelines, icons, an illustrated header), CSS shapes and gradients, and small data: images. Where the content has numbers, rankings, dates or steps, draw a chart or diagram. Do not leave a page as text cards alone.

## Acceptance criteria
1. MCP `initialize` instructions and `publish_artifact`'s description both carry the words, and the look sentence: `workers/api/test/look.test.ts` (key endpoint; app host compared equal).
2. Claims checked against `workers/view/src/header-constants.ts`: `default-src 'none'`; `img-src data: blob: {sdk}`; `font-src data: {sdk}`; scripts only inline or from `/_sdk/`, so none from other sites; `/i/` is not an allowed image source (viewer README: "Not /i/"). Inline SVG and CSS need no source.
3. Three notes done as listed; one new test.
4. Results below.
5. After merge: for the executive and the founder.

## How to verify
`npx tsc --noEmit -p .` (no output, passes); `npx vitest run --project workers`: 25 files, 765 tests passed; `npx vitest run --project smoke`: 1 file, 90 tests passed; `scripts/work-check lint`: "work-check: 78 task(s) ok". The smoke does not pin the instruction's wording, so no smoke test changed.

## Limitations / proposals
None.
