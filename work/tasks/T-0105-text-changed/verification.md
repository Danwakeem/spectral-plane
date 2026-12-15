---
task: T-0105
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: f9a3e0e2501a931ea97080cf2e70a5863e9ab923
verdict: pass-with-notes
---

# T-0105 verification

Round 2 (the final round). HEAD f9a3e0e: two commits on 4037150 (T-0103). Risk `standard`. I reviewed `git diff 47da1c2 HEAD` and the whole change against the contract again. There are no blocking findings. Two sentences of the README are broader than the code, and should be corrected at merge (notes N1 and N2).

## History: round 1 (47da1c2), fail
Three cases that `result.md`, the README and `founder-checks.md` described as refused attached, labelled, to a different paragraph:
- B1: the last part of a page, rewritten, with a paragraph inserted before it. Its stored suffix is empty, so nothing after it was checked.
- B2: a long (cut-quote) paragraph deleted with a short paragraph sliding into its place.
- B2: founder check 6 on a long paragraph. The word test counted common words and took the shorter text.

What changed in f9a3e0e:
- When the quote is the part's whole text and the stored suffix is empty, the part must still end the page.
- A cut quote now needs at least min(3, n) shared distinct words of 4 or more letters, at least a quarter of the quote's, and at least half of the candidate's own. It also needs no other same-tag sibling under the same parent to share as many.
- `.b.changed` now comes before `.b.resolved` in the CSS.
- The test asserts that "as recorded" equals the stored snapshot.
- New rows for B1, B2, the contrived "Done" list cases, and a resolved changed bubble.
- The documents restate the answers.

## 1. Checks on this head (run by me)
- `npx tsc --noEmit -p .`: exit 0.
- `npx vitest run --project workers`: 36 files, 1234 passed.
- `npx vitest run --project view`: 14 files, 416 passed.
- `npx vitest run --project smoke`: 1 file, 158 passed.
- `npx vitest run --config vitest.browser.config.ts`: 25 files, 269 passed, 3 skipped (the opt-in screenshot describes). This includes `sizing.test.mjs` and all of `comments.test.mjs` in both host shapes. After the run, `git status` was clean.
- `shellcheck scripts/*`: exit 0.
- `scripts/deploy-guard`: ok (2 wrangler configs).
- `scripts/work-check lint`: 102 tasks ok.

### The tests ran this worktree's `page-preview.html`
`node_modules` is a real directory in this worktree, and `@spectral/*` link to this worktree's packages.
- I removed the new end-of-page check and the sibling rule in `sameSpot`, then ran `-t "T-0105"`. "gives each revision its stated answer" failed in both shapes: "the last paragraph rewritten, with a short paragraph inserted before it: expected 'W' to be 'F'".
- I restored the file with `git checkout --`. `git status` then showed only this file as untracked.
- My own harness, run against this worktree's Workers, also changed its answers between rounds 1 and 2 exactly where the new code changed: cases 3, 5 and 8 went from W to refused.

## 2. Criterion 1, the founder's case: pass
In both shapes, a short paragraph with no id rewritten in place shows the following:
- It stays attached, with the dashed **Text changed since** badge (`role="note"`, a `title` and an `aria-label`).
- Its bubble is grey (`#737373`), not blue.
- "as recorded" equals the stored snapshot: the old text.
- "Show on page" lights the part, and "Ask the agent" sends one message that quotes the recorded text.

A long paragraph (quote cut at 300) also stays attached, labelled, when it is made shorter in place:
- the task's fixture, 117 characters
- my two-sentence version (case 28)
- my one-sentence version that keeps more of the words (case 30)

A long paragraph cut down to one short sentence that keeps few of its long words is refused (case 27, note N1). That was also the answer before this task, so it is not a regression.

## 3. Criterion 2, wrong matches: pass
My scratch harness uses the test file's helpers, this worktree's Workers, the anchor from the interface's own `describe`, and both shapes. The two shapes gave identical answers. R is attached to the right part and labelled. "refused" is "Not on this version". W is a bubble elsewhere. Every W carries the label.

| # | Version 1 → the version shown (anchor from version 1) | Round 1 | Round 2 | Right? |
| --- | --- | --- | --- | --- |
| 1 | short paragraph rewritten in place | R | R | yes |
| 2 | long paragraph made shorter in place (the fixture) | R | R | yes |
| 3 | long paragraph deleted, short next paragraph slides in (B2) | W | refused | yes |
| 4 | long paragraph deleted, long same-topic next paragraph slides in | refused | refused | yes |
| 5 | founder check 6, long: shortened, plus a short same-topic paragraph above it (B2) | W | refused | yes |
| 6 | founder check 6, short | refused | refused | yes |
| 7 | last part of the page rewritten in place | R | R | yes |
| 8 | last part rewritten, plus a paragraph inserted before it (B1) | W | refused | yes |
| 9 | first part of the page rewritten in place | R | R | yes |
| 10 | first part rewritten, plus one inserted before it | refused | refused | yes |
| 11 | two adjacent paragraphs rewritten, comment on the first | refused | refused | strict, as stated |
| 12 | two long paragraphs swapped, the commented one rewritten | refused | refused | yes |
| 13 | empty and whitespace-only neighbours, rewritten in place | R | R | yes |
| 14 | empty neighbour before it removed, rewritten | refused | refused | strict |
| 15 | empty `p` inserted before it, rewritten | refused | refused | yes |
| 16 | nested `li` rewritten in place | R | R | yes |
| 17 | nested `li`, one inserted before it, rewritten | refused | refused | yes |
| 18 | table cell "B2 old value" (exactly 12 code points) rewritten in place | R | refused | lost; stated (a 12-length quote is treated as cut) |
| 19 | column inserted before the cell, cell rewritten | refused | refused | yes |
| 20 | one-word `li` rewritten | R | R | yes |
| 21 | short `li` deleted among ten identical "Done" items | W | W | known wrong answer, stated and tested |
| 22 | the same, plus one more "Done" | W | W | known wrong answer, stated and tested |
| 23 | section replaced by an unrelated section in the same place | attached | attached | accepted ("whole section replaced") |
| 24 | text of exactly 40 code points rewritten in place | R | refused | lost; stated (the cap lengths) |
| 25 | long paragraph rewritten, its next paragraph rewritten too | R | R | yes |
| 26 | long paragraph replaced in place by a short unrelated one | attached | refused | yes |
| 27 | **long paragraph cut to one short sentence in place** ("Rent and wages are rising, so every team should review its costs.", 6 of about 37 long words) | R | **refused** | lost; see N1 |
| 28 | long paragraph cut to two sentences in place | not run | R | yes |
| 29 | long paragraph shortened in place, a long same-topic sibling after it | not run | R | yes (the sibling rule does not refuse it) |
| 30 | long paragraph cut to one sentence that keeps more of its words | not run | R | yes |
| 31 | **long paragraph deleted, and the next paragraph largely restates it** (the fixture's shortened text plus a sentence) | not run | **W, labelled** | wrong; see N2 |
| 32 | long paragraph rewritten with no shared words | not run | refused | yes |
| 33 | long `li` shortened in place | not run | R | yes |
| 34 | long last paragraph shortened, plus a short paragraph inserted before it | not run | refused | yes |

No wrong attachment is unlabelled. Every wrong attachment shows the recorded text, and "Ask the agent" quotes it. No tool call or chat message follows from a match.

## 4. The three changed expectations: genuine (unchanged since round 1)
- Risk, column 9: O → R, and the rewritten `<p>` carries the truth mark.
- Summary, column 4, the page with no ids: F → R, labelled.
- The frame-message keys gain `changed`.
- A `[data-changed]` count is asserted in every sketch cell. The new assertion that "as recorded" equals the snapshot is stricter than round 1's "not empty".

## 5. Criterion 3, the frame boundary and FDN-027: pass
- Each bubble item still carries only one new boolean, `changed`. The keys test still checks that no note, label or thread id reaches the frame.
- The sibling rule walks `parentElement.firstElementChild` and `nextElementSibling` on the inert parse, and reads the cached text spans. No selector or markup is built from stored strings: the diff from 4037150 adds no `querySelector`, `innerHTML`, `setTimeout`, `setInterval` or `requestAnimationFrame`.
- The new tests wait on locators and `waitForFunction`.

## 6. Nothing else breaks: pass
- A resolved thread found by its place now keeps the hollow, dashed resolved bubble. This is tested in both shapes. It no longer looks different from a resolved exact match, which is acceptable for a resolved thread.
- Exact matches are still blue and unlabelled.
- The bubble switch, saving a comment, "Ask the agent", theme and sizing (T-0103) pass in the full browser suite.
- Only the T-0105 folder changed under `work/tasks`.
- Publish keys, take-down and what the public viewer serves are not touched.

## Notes for the merge (not blocking)
- **N1. A long paragraph cut to one short sentence is refused, and the README does not say so clearly.**
  - Why: a paragraph over 300 characters usually has about 30 to 40 distinct long words, and a one-sentence summary rarely keeps a quarter of them (case 27).
  - The founder's "make this shorter" can produce exactly that. They would then see "Not on this version", as before this task.
  - The README's answer list says "a paragraph (short or long) rewritten or shortened in place … stay". It lists as refused only "a long paragraph replaced by words that share few of its own". That is true by the rule, but a reader would not recognise a one-sentence summary in it.
  - Suggested README addition: "a long paragraph (over 300 characters) cut down to one short sentence usually keeps under a quarter of its long words and is refused".
  - Suggested `founder-checks.md` addition: under "What a failure means", "Still 'Not on this version'", the question "was the paragraph over about 300 characters and cut to one sentence?".
- **N2. A long paragraph deleted when the next paragraph restates it attaches to that next paragraph, labelled (case 31).**
  - The README and `result.md` say that deletion with a sliding neighbour is refused "short or long". That holds for ordinary neighbours (cases 3 and 4).
  - It fails when the next paragraph shares at least a quarter of the old quote's long words and draws half of its own long words from them. For example: "remove this, it repeats the next paragraph."
  - The comment then sits, labelled, on the paragraph that holds the same content. That is low harm.
  - Suggested fix: add one line to the known wrong answers in the README and `result.md`.
- Quotes of exactly 12, 40, 100 or 300 code points that were not cut are treated as cut. So short cells and items of those lengths, rewritten in place, are refused (cases 18 and 24). `result.md`'s limitations and the README's rule state this. It is conservative.
- As in round 1: the layer-1 case "id kept, text edited" is the same situation but unlabelled. This is worth a small follow-up.

## Verdict
Pass with notes.
- **Criteria 1 and 3** hold in real use in both shapes. The round-1 blockers B1 and B2 are fixed and tested.
- **Criterion 2:** the tightened rule refuses every ordinary insertion, deletion and reorder case I built. The wrong answers that remain are all labelled: the two "Done" cases, which are stated and tested, and case 31, which needs one sentence in the docs (N2). The cost of the tighter rule is that a long paragraph cut to one short sentence falls back to "Not on this version" (N1), which is the behaviour before this task. The docs should say so plainly.
- **Criterion 4:** all local suites pass. The deploy smoke and the founder's check remain after merge.
