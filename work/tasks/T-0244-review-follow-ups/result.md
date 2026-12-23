---
task: T-0244
assignee: worker
status: in-review
---

# T-0244 result

All ten items are done. No schema, migration, binding or authorization change. `packages/core/src/rate-limit.ts` and the API's limiter code are unchanged; the only limiter-related code change is the header of item 10.

## Items

| # | What changed | Checked by |
| --- | --- | --- |
| 1 | The comparison card's drawing has three option columns, one marked, with a shaded band for each criterion above its values. | Screenshots, wide and phone. |
| 2 | A template may have a `spaceNote`, shown instead of `note` for a copy made in a shared space. The RSVP's says the copy starts private to the space, and that answers need it made public afterwards (where the space allows) with visitors' changes on. `listTemplates` answers it; README updated. | Screenshots; `app-templates.test.ts` compares the listed fields. |
| 3 | With a category chosen, the empty line names it and offers "Search all categories" or "clear the search". With "All", it is as before. | Screenshots; the button was clicked in the screenshot run and showed the one card. |
| 4 | `ids()` takes the template's fixed ids: explainer, summary, trip, plan, calendar. A part named like one gets `-2`. | `page-templates.test.ts`. |
| 5 | `list`: the item text may shrink (`min-width:0`). `quiz`: header and sections wrap anywhere, fieldset may shrink. | `look.test.mjs`, at 390 px, for the page and inside each part. |
| 6 | The criterion name wraps to the width of the scrolling box (`cqi`). With four or five options the box has `tabindex="0"`, `role="region"` and a label. | `look.test.mjs`: Tab reaches the box, an arrow key scrolls it, the name stays inside it. Screenshots. |
| 7 | Tests for the control-character refusal, the link's written start, its parsed scheme (with a stand-in `URL`, as no real parser can reach that check) and `anchor`'s own check. | `page-templates.test.ts`. |
| 8 | Test of the guess limit on a connected domain. | `view/test/rate-limit.test.mjs`. |
| 9 | A binding that throws or rejects refuses nobody (API and viewer); a block ends after 60 seconds and not before. | `api/test/rate-limit.test.ts`, `view/test/rate-limit.test.mjs`. |
| 10 | The viewer's 429 on `/s/…` carries `Access-Control-Allow-Origin: *`, on both routes. | `view/test/rate-limit.test.mjs`; also that `/a/…` does not. |

## Tests fail when what they guard is removed

Each mutation was applied, run and restored. Each made its test fail:

- the connected-domain route left without `guarded()`;
- the limiter's `catch` refusing instead of allowing (API and viewer);
- a block that never ends;
- no header on the 429;
- no control-character refusal;
- no written-start check, no parsed-scheme check, no check in `anchor`;
- no fixed ids;
- no wrapping on `quiz`, no `min-width:0` on `list`, no width limit on the criterion name.

## Choices to check

- Fixed ids are taken even when the page lacks that part, so a section keeps its id when the part is added by a later edit. A page made earlier with, say, a "Links" section and no links would get `links-2` for it if it were rendered again.
- The templates `list`, `quiz` and `comparison` are now `version: 2`, because `templates/index.ts` says a changed page raises it.
- The keyboard and label attributes are only on tables of four or five options; fewer never scroll.

## Checks

| Command | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | exit 0 |
| `scripts/deploy-guard` | ok, 2 configs |
| `npx vitest run --project workers` | 71 files, 1813 passed |
| `npx vitest run --project view` | 18 files, 475 passed (see below) |
| `npx vitest run --project smoke` | 55 passed |
| `npx vitest run --config vitest.browser.config.ts browse-react look.test` | 2 files, 26 passed |

In this worktree `sdk.test.mjs` reads `node_modules/@ui-sdk` under the worktree, which is not there. It passed with a temporary link to the main checkout's copy, removed afterwards; without the link that one test fails with `ENOENT`.

Criterion 2: the nine examples were rendered from the merge base and from this branch. `list`, `quiz` and `comparison` differ in their `<style>` only; the other six are identical.

The new browser test adds a few seconds at most (the file run filtered to it takes 7 s with stack start-up).

## Not verified

Safari, Firefox, a real phone, a screen reader, production. The other browser test files were not run; CI runs them.
