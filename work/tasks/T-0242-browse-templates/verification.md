---
task: T-0242
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: f00011f2cc9f73b858b3f00e183d3c61175829cf
verdict: pass
---

# T-0242 verification

## Blocking findings

None. All eleven acceptance criteria hold in use, and none of the three boundaries is opened.

## Suggestions

1. **The comparison preview draws the table from before T-0243.** It has four columns: an empty corner, a column of criterion names, then three options. The page now has three option columns only, and each criterion's name is a full-width band above its row of values. The preview still reads as a comparison table with one marked column, so criterion 11 holds, but it is the one drawing that no longer matches its page. Fix in `Comparison()` in `workers/api/app/src/components/template-preview.tsx`: three columns, with a shaded band between the rows of values.
2. **The RSVP note in a shared space points at a box that is not there.** On `/browse?space=…` the dialog offers only Private, while the note says the page must be public with the box "ticked". Read from the code, not opened in a browser. Words such as "turned on" would fit both cases.
3. **The empty line blames the search when a category is also chosen.** With "Events" chosen, searching "trip" says "No templates match your search", though the trip plan is under Planning. "Clear search" then shows Events only. Clearing the category too, or naming it, would help.
4. **`result.md` is out of date after the rebase.** It names commit `5b23e6a`, which is not on the branch, and says the tests ran without T-0238 and T-0243. The counts below are on the rebased head.

## What was checked

- **Access (code and tests).** `listTemplates` needs the session; `copyTemplate` needs the session and form token. The only callers are the two existing `/_api/templates` routes. No adapter file changed, and `http.ts` and `mcp.ts` do not mention templates. In `copyTemplate` only the copy's title changed; authorization, limits and "a copy in a space starts private" are untouched. The tests of limits and spaces use the board, through the same path.
- **`category` and `note`** are constants in core.
- **The nine copies.** Their html is made by `renderPageTemplate` from each `example`; nothing is stored by hand. The workers test compares the stored file with the renderer's output for all nine, and the RSVP's slots. The copied comparison page shows T-0243's side-by-side table at 390 px and 1280 px.
- **Copies in Chromium, local Workers.** All nine copied publicly through the app and opened as a visitor at 390 px. The eight other than the RSVP had no sideways scroll there, and were also looked at at 1280 px. The quiz gives a score.
- **RSVP.** Public with the setting on: an answer was saved and was still shown after a reload. Public with it off, and private in the app: the "Answers are not being collected here" words, no form, no page error.
- **Browse, 390 px and 1280 px, light and dark.** Four headings with the right templates, ten drawings, no sideways scroll. The other nine drawings match their pages' layouts. Also seen in the light arcade theme at 1280 px.
- **Search and filters.** Search narrows with each change over title, description and category, in any letter case. No request was made while searching or filtering. Tab goes from the labelled search box through the five filters to the cards; Enter chooses a filter and `aria-pressed` follows.
- **React rules.** Lint passes; the filter is derived during render.
- **Category words written twice.** Tests would catch drift: the workers test fixes which templates are under each word, and the browser test fixes the four headings and the cards under each. The type check would not. A category missing from the screen's list would hide its cards without an error, so those tests matter.

## Commands

| Command | Result |
| --- | --- |
| `npm run build:app` | exit 0 |
| `npm run check` | exit 0 |
| `npm run lint:react` | exit 0 |
| `scripts/deploy-guard` | exit 0, 2 configs |
| `scripts/work-check lint` | exit 0, 239 tasks |
| `npx vitest run --project workers` | exit 0, 71 files, 1807 tests passed |
| `npx vitest run --config vitest.browser.config.ts browse-react no-sideways` | exit 0, 2 files, 29 tests passed |

Chromium also logged "Unrecognized Content-Security-Policy directive 'webrtc'" as console errors during the manual run. This change touches no policy header.

## Not checked

- Copying one of the nine into a shared space, by hand or by test (only the board is tested there).
- The dark arcade theme, a real phone, a screen reader, production.
- The other browser test files; CI runs them.
