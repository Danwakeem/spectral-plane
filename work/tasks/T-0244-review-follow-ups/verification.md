---
task: T-0244
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: ab8b0f2b8393cd42500f445b345c50e6b8093680
verdict: pass
---

# T-0244 verification

All ten items and the four acceptance criteria hold. Nothing blocks.

## Blocking findings

None.

## Two questions the worker left open

**Fixed ids taken even when the part is absent.** It can move a comment's anchor, but not on any page today. A `summary` with a section "Links" and no links block had the id `links` and now gets `links-2` when rendered again, so a comment pinned to `links` would no longer find that id. No route, tool or screen renders a stored page's data again: `renderPageTemplate` is called only to build the Browse list from the nine examples, whose ids did not change, and `editPageTemplateData` only by tests. A copy already made is stored HTML and is not touched. So the cost now is nil, and it is best paid before the assistant that edits pages exists. The choice is the right one: otherwise adding a links block later would move the section's id instead.

**`version: 2` on `list`, `quiz` and `comparison`.** `packages/core/src/templates/index.ts` says a version is "Raised when the template's page or starting state changes. Copies already made never change." The pages of these three did change (their style), so the rule requires it, and the other six rightly stay at 1. The number's only use is `templateVersion` in the answer to a copy. It is not stored, and nothing compares it, so existing copies and data are unaffected.

## Suggestions

1. The comment in `workers/view/src/index.ts` and the README line say every other answer on `/s/…` carries `Access-Control-Allow-Origin`. The `405` there (for `OPTIONS` or `PUT`, say) does not, and did not before. No page we make sends one. Wording only.
2. The parsed-scheme test replaces `URL` with a stand-in, because no real input reaches that check. It does fail when the check is removed, so it guards a second line of defence, but it is close to a test of the code's shape. Fine to keep; not a pattern to repeat.
3. Nothing in the tests fails if a new template forgets to pass its fixed ids to `ids()`. A check over all templates that ids are unique with colliding titles would catch it. Only worth it when a tenth template is added.

## What was checked

**Item 10, what the viewer serves.** The same 416 requests were sent to a local viewer built from `origin/main` and from this branch, with the real rate limits on: 13 addresses (page, picture, preview, data, unknown ones, root, robots, icon, look file) by GET, HEAD, POST and OPTIONS, on `speck.page` and a connected domain, before a block and after a block earned on `/a/`, `/i/` and `/s/`. Status, headers and a hash of the body were compared, leaving out `ETag`, `Connection` and the exact `Retry-After` number. The only differences are 48 `429` answers on `/s/<id>`, which gained `Access-Control-Allow-Origin: *` and nothing else. No `429` elsewhere has it. The files behind the look address are the same in both trees.

**Item 4.** 36,000 pages (4,000 for each of the nine templates) with colliding and hostile titles, and optional parts present or absent at random: no repeated id, and only `a-z`, `0-9` and `-` in ids.

**Criterion 2.** `rsvp`, `trip`, `calendar`, `explainer`, `plan` and `summary` examples are byte-identical to `origin/main`. `list`, `quiz` and `comparison` differ only inside `<style>`. Starting slots are the same for all nine.

**Items 5 and 6**, in Chromium at 390 and 320 px on pages served by the local viewer: `list` (a ranked one at 390 px only) and `quiz` (also after scoring) with 60-letter words do not scroll sideways. Comparisons of three, four and five options, with 60-character criterion names both as words and unbroken, do not scroll the page. The name stays inside the box at the start, middle and end of the scroll. With four and five options Tab reaches the box, the right arrow scrolls it, and it has a role and a label; with three it never scrolls.

**Items 1 to 3**, in Chromium at 1280 and 390 px: the comparison drawing matches the page's table. The shared-space dialog shows the new note and has no box. The note is true: the copy was private and said answers were not being collected; after "Make public…" with visitors' changes ticked, a visitor's answer was saved. With "Fun" chosen and "trip" typed, the line names the category; "Search all categories" showed the one match, and "clear the search" showed Fun's one card. `spaceNote` is a fixed string in core. Both template routes refuse a key without a session.

**Items 7 to 9.** Ten changes were made one at a time in a scratch copy and each made its test fail: no `guarded()` on the connected domain, refusing when the counter fails (API and viewer), no header on the `429`, a block that never ends, no control-character refusal, no written-start check, no parsed-scheme check, no check in `anchor`, no fixed ids. Restored, they pass. `rate-limit.ts` and `workers/api/src` are unchanged by this branch.

**Fail-open with T-0239.** With every rate-limit binding throwing and every write of the abuse count failing, 80 requests with a good key were answered `200`, 80 with a wrong one `401`, and an MCP batch and a sign-in were let through.

No `useEffect`, timer or skipped test was added.

## Commands and counts

| Command | Result |
| --- | --- |
| `npm run build:app`, `npm run check`, `npm run lint:react` | exit 0 |
| `scripts/deploy-guard` | `ok (2 wrangler config(s))` |
| `npx vitest run --project workers` | exit 0, 72 files, 1823 passed |
| `npx vitest run --project view` | exit 0, 18 files, 475 passed |
| `npx vitest run --project smoke` | exit 0, 55 passed |
| `npx vitest run --config vitest.browser.config.ts browse-react look` | exit 0, 2 files, 26 passed |

For the view project a temporary link to the main checkout's `node_modules/@ui-sdk` was made in this worktree and removed after the run.

## Not verified

Safari, Firefox, a real phone, a screen reader, production, and the other browser tests, which CI runs.
