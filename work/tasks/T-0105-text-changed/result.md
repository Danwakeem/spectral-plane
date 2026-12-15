---
task: T-0105
author: worker
---

# T-0105 result: a comment stays on its part when only the part's text changed

## What was built
All in `workers/api/src/page-preview.html`, local to the finder, the thread label and the bubble style (T-0103's sizing code is untouched):
- `finderOf(doc).sameSpot(anchor)`: a new last step, called by `placeThreads` only where `find` returned null.
- `placeThreads` keeps a `changed` set (thread numbers found by place alone). `sendBubbles` adds one boolean, `changed`, to each item sent to the frame (still only a path, a place, a number, two flags).
- The thread list shows a **"Text changed since"** badge (`[data-changed]`, `role="note"`, `title` and `aria-label` say the part is in the same place but its text is not what the comment was written on) instead of "Not on this version". "as recorded" still shows the old text. "Show on page", "Ask the agent" and the bubble work as for an attached thread (they key on `places`).
- Bubble style: the frame has no CSS tokens (it is a shadow root in the page), so it reuses the interface's colours as constants: the exact bubble is blue `#2a7de1` (unchanged); the changed bubble is the interface's `--ring` grey `#737373` with the same white border and white number, solid, so it differs from blue (exact) and from the white dashed resolved one. In the list the badge is the outline badge with a dashed `--ring` border and `--muted-foreground` text.
- `workers/api/README.md` describes the step and its answers. Screenshots (390 wide, light and dark): `text-changed-light-390.png`, `text-changed-dark-390.png`.

## The rule (strictest I could build from what the anchor stores)
`sameSpot` returns the element only if ALL hold:
1. The anchor has `tag`, `look`, a `path` and a `text` with quote, prefix, suffix (an anchor with no text, or from before fingerprints, is refused).
2. The path resolves, with `resolveExact`, to exactly one element, with the stored tag; if the path starts at an id, that id is there exactly once (an id that is gone refuses).
3. No element of the stored tag has the stored `look` (so nothing "moved elsewhere": the existing layers follow that; copies of the old text refuse too).
4. Neighbours: the 32-code-point-or-less stored prefix ends exactly where the part's text starts, and, when the stored quote is the part's whole text, the stored suffix starts exactly where it ends. If the prefix is empty and the part began the page (`position` 0), it must still begin the page. With no side checked at all: refused.
5. If the stored quote is the part's whole text (its length is not one of the caps 300, 100, 40, 12), the suffix must follow the part now, or, when the stored suffix is empty (the part ended the page), the part must still end the page (round 1, B1).
6. If the quote may have been cut (length equals a cap), there is no suffix to check. The new text must then be the old one rewritten (round 1, B2): it shares at least min(3, number of the quote's words) distinct words of 4 or more letters (case-folded) with the quote, at least a quarter of the quote's such words, and at least half of its own such words; and no other same-tag sibling under the same parent shares as many such words with the quote as the candidate does (the real part is then probably that sibling, moved by an insertion).

Why this and not "sibling count unchanged": the anchor does not store sibling counts and its grammar is out of scope. The prefix/suffix are the neighbours' text, already stored, and they test exactly what a sibling count would.

## Each wrong-match case and its answer (tests in `comments.test.mjs`, both host shapes; these are the true answers)
Attached and labelled (right):
- Founder's case, short paragraph rewritten in place; long (over the cap) paragraph made shorter in place; the last paragraph of the page rewritten in place; a list item rewritten in place; a part rewritten under a section that has an id.
- Whole section replaced, same tag, same place, neighbours as they were: attaches, labelled. Accepted: the same place, the label says the text changed, the old text is shown.

Refused (Not on this version):
- Paragraph inserted before the rewritten one, short or long, and also when it is the last paragraph of the page (B1) or a long one with a short or a long same-subject paragraph inserted above it (B2, founder check 6).
- Commented paragraph deleted and the next one slides in, short or long (B2); also when the next one is rewritten.
- Long paragraph replaced by unrelated words.
- List item rewritten and moved down one place; table row rewritten and moved.
- Same place but another tag; the id the part had is gone; a heading added just before; the paragraph before also rewritten (strict by design).
- The part kept its id and its text was rewritten: not this step; it stays through layer 1 as before, unlabelled.

Known wrong answers (attached, labelled, recorded text shown; tests state them as such):
- A short list item deleted when identical items ("Done" x10) follow it: the next "Done" slides in and gets the comment. Also when one more "Done" is added at the end.
- Remaining compound gap: a rewritten long paragraph with a long paragraph inserted above it that shares more than a quarter of the quote's long words and more than the real one: not possible in practice, because the real, rewritten paragraph sits beside it and the sibling rule refuses; it would attach only if the real one was also reworded away from the old words.

## Proof of each criterion
1. `comments.test.mjs`, "T-0105 ... gives each revision its stated answer" and "draws the changed bubble differently ..." in `proxy` and `direct`: label text and title, grey class, computed style differs from the exact bubble, Show on page lights the part, Ask the agent sends one message quoting the recorded text and naming the thread.
2. The same table (`SPOT_CASES`), one revision per row; every existing test passes with the changes listed below.
3. The existing frame-messages test now expects the item keys `changed, from, fx, fy, n, resolved, steps`, and still checks no note text, label or thread id was received.
4. Suites, this worktree, round 1 fix: `npx tsc --noEmit -p .` ok; workers 36 files, 1,234 passed; smoke 158; view 416; browser 25 files, 269 passed, 3 skipped (screenshot describes); `shellcheck scripts/*`, `scripts/deploy-guard`, `scripts/work-check lint` ok. After merge: the deploy smoke and the founder check on the ChatGPT thread are pending.

## Existing expectations that changed (spec changes)
In "the sketch's revisions on rendered pages" (`SKETCH_ANSWERS`):
- "risk" column 9, "the risk sentence rewritten", both pages: was O (rightly not attached), now R. The paragraph is rewritten in place under the same parent, which is the founder's case. The revised page now marks the rewritten `<p>` with the test's truth attribute so that the test can see the bubble is on it; and the label is asserted (`changedIn`).
- "summary" column 4, "one number in the summary edited", page with no ids: was F (not attached though the part is there), now R with the label. The same case with ids is unchanged (layer 1, no label).
- Every other cell, and every other test, is unchanged. The frame-messages key list gains `changed`. No assertion weakened; a new `[data-changed]` count is asserted in every cell.

## Review round 1 (failed) and what changed
Round 1 found three cases described as refused that attached to a different paragraph: B1 (the last paragraph rewritten with a paragraph inserted before it: its stored suffix is empty, so nothing was checked after it) and B2 (a long paragraph deleted with a short one sliding in, and founder check 6 on a long paragraph: the word test counted common words and took the shorter text). Fixed in one new commit: rules 5 and 6 above, each with tests in both shapes. Also: a resolved thread found by its place keeps the hollow dashed bubble (`.b.changed` now precedes `.b.resolved` in the CSS; tested); the test asserts that "as recorded" equals the stored snapshot; the two contrived "Done" cases are listed as known wrong answers. Review rounds used: 1 of 2.

## Limitations
- The two "Done" cases above, and the compound gap named there.
- A quote whose length is exactly 12, 40, 100 or 300 but was not cut is treated as cut (no suffix check, only the word test); a short one-word part of exactly 12 letters rewritten to a word sharing nothing is refused.
- A long paragraph rewritten with few of the same long words is refused (Not on this version, as today).
- Suggestion, not done: the layer-1 case "the text under a kept id was edited" is the same situation (same place, text changed) but is shown unlabelled and with a blue bubble, as before. Marking it would be a small follow-up.
- The T0098 screenshot describe (opt-in) now shows its "lost" thread 1 as attached and labelled, as that revision is a rewrite in place.
