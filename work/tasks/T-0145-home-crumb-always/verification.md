---
task: T-0145
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 6f1a780c008fafb2e746f3acfac0e31a959b020e
verdict: pass-with-notes
---

# T-0145 verification

Risk `standard`, one review round. The final commit is 44b6905, one commit on main 602545b (branch `t-0145-final`). That main includes T-0147's `settled` helper and T-0143.

How the review went:
- **Full review on ccc12d9**, on main e8921af (branch `t-0145`).
- **Check of 44b6905.** I compared `git diff e8921af ccc12d9` with `git diff 602545b 44b6905`:
  - Identical for `workers/api/app`, `workers/api/src` and `folders-react.test.mjs`.
  - `pins-react.test.mjs`: the same hunks, now applied next to T-0147's changes. In the folder, the Gamma pin is wrapped in `settled` (line 248). So the write has been answered before the new `page.reload()`, and the strip is measured on stored state.
  - `workers/api/DESIGN.md`: the folder-path note now says that the lone top-level "Home" is the current step, not a link and not a drop target. That matches the code. It no longer tells the history.
  - `result.md` gained an "After review (executive)" section.
- **Merge 6f1a780** (origin/main with T-0149, 7d71831, merged in, no conflicts). `git diff 44b6905 6f1a780 --stat` shows only `workers/api/test/share-metadata.test.ts`, T-0149's task files, and this task's `verification.md` and contract `status:` line. No product code or test of this task changed, so nothing was re-run.

I changed no tracked file; the only change in the worktree is this file. Scratch logs are under `/tmp/spectral-plane/T-0145-review/`. No test called a Cloudflare service.

## Criteria

1. **At the top level of Pages the path shows "Home" under the tabs: pass.**
   - `pages.tsx` draws the path whenever the page is not a search.
   - At the top level "Home" is a `span` with `aria-current="page"` and no link.
   - `homeAlone` in `pins-react.test.mjs` checks this at wide and at phone width. It also checks the order: tabs, then path, then strip.
   - What each state shows:
     - Archived: the path shows, as it does inside a folder.
     - A search: no path.
2. **Going into a folder and back does not shift the content below the path (within 1 px), at desktop and phone width: pass.**
   - The tab row now has `mb-3` in every state except a search. The top-level "Home" step has the same padding as the link inside a folder.
   - The strip's top, measured from the top of the document, is within 1 px in both places (pins-react, wide and phone).
   - **The reload before the wide measurement** hides nothing about the path. `Screen` is keyed by place and search (`pages.tsx:220`), so any status line is cleared on each navigation. The 66 px the worker saw was the status line from the test's own pin inside the folder, which then went away at the top level; the path did not cause it. The phone variant moves into the folder and back by clicks, with no reload, and passes within 1 px.
   - **The loading skeleton** got a path row, in both the React and the server-rendered versions. The stay-signed-in skeleton match (field and card at the same y) passes at every size, in both schemes.
3. **A click on the brand opens `/pages` at the top level; the bar's layout is unchanged: pass.**
   - The brand is one `<a>` to `/pages` with the name "Spectral Plane, home". It wraps only spans, so nothing interactive is nested inside it.
   - The sheet title and the skeleton keep the plain brand.
   - folders-react clicks the brand from inside a folder and from Access, and both land on `/pages` with no query.
   - In stay-signed-in, the bar box is equal in every state, the first nav link is within 1 px, and the T-0144 brand-width tests pass.
4. **Folders, dragging to "Home", bulk actions, pins and the sticky bar work as before: pass.**
   - **Deviation: "Home" at the top level is not a drop target** (`blocked={place === null}`). A person loses nothing:
     - before this change there was no Home step at the top level;
     - a drop on the current place does nothing.
   - Inside a folder, "Home" takes drops. One `useDroppable` serves the mouse, touch and keyboard sensors alike. Mouse drops onto Home are tested for one page and for ticked pages.
   - **The phone long-press test now presses the top part of the card.** This is a legitimate change. On the 390x800 screen the path row moves the card's centre below the edge. A person presses the visible part of the card, and the drag still lifts it and moves it into the folder.
   - No test was skipped or weakened, and no timeout was raised.
5. **`npm run lint:react`, `npm run check`, `npm run test:browser`, `scripts/work-check lint`: pass.**
   - Checks run:
     - `lint:react`: clean on both heads.
     - `check`: clean (ccc12d9).
     - `scripts/work-check lint`: 139 tasks ok (ccc12d9).
     - `npx vitest run --project workers app-react`: 16/16 (ccc12d9).
   - Browser files on ccc12d9, each run alone:

     | File | Passed |
     | --- | --- |
     | pins-react | 9/9 |
     | folders-react | 12/12 |
     | bulk-react | 6/6 |
     | stay-signed-in | 12/12 |
     | no-sideways-scroll-react | 42/42 |

   - On 44b6905, after `npm run build:app`, I ran pins-react, folders-react and no-sideways-scroll-react together: 3 files, 63/63 passed.
   - I did not run the full `npm run test:browser` suite myself. The worker reports 402 passed and 3 skipped. CI is the full check.

Security boundaries: none is touched. The server skeleton gains only a block and a CSS rule, with no script and no inline style. The response headers are unchanged. The Allow skeleton and the plain skeleton (Access, Account) are unchanged.

## Suggestions (not blocking)
- At the top level, on the Archived tab, a click on the brand keeps Archived. The address is the same, so `Screen` keeps its state; the Pages nav link already behaves this way. The contract mentions the Published tab. I found this by reading the code.
- A cold load of a search (`/pages?q=…`) still gets the path row in the skeleton. The cards then jump about 40 to 50 px when loading ends.
- A status line that goes away on navigation still shifts the content, by its own height. This was already so before the change.
- There is no keyboard or touch test of a drop onto "Home" inside a folder. The brand's focus ring and missing underline are set by classes and not asserted.
