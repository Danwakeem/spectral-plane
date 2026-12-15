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
5. If the stored quote may have been cut by the anchor-size caps (its length is 300, 100, 40 or 12 code points, the caps of `FITS`), the suffix lies inside the old text and cannot be checked. Then the new text must also share at least half of the words of the shorter of (old quote, new text). Reason: a long paragraph (over 300 characters) is the likely case for "make this shorter", and without a suffix an insertion before it plus a rewrite would otherwise attach to the inserted paragraph.

Why this and not "sibling count unchanged": the anchor does not store sibling counts and its grammar is out of scope. The prefix/suffix are the neighbours' text, already stored, and they test exactly what a sibling count would.

## Each wrong-match case and its answer (tests in `comments.test.mjs`, both host shapes)
- Founder's case, short paragraph rewritten in place: attaches, label, grey bubble.
- Founder's case, long (over the cap) paragraph made shorter in place: attaches, label.
- Long paragraph replaced by unrelated words: Not on this version (word overlap).
- Paragraph inserted before, commented one unchanged: follows the content (layers 2/3), no label (as before).
- Paragraph inserted before, commented one also rewritten, short: Not on this version (the suffix does not match the inserted paragraph's followers).
- Same, long: Not on this version (words), unless the inserted paragraph shares half the words (known, listed under limitations).
- Commented paragraph deleted, the next slides into its place (also when the next one is rewritten): Not on this version (the suffix, which began with that next paragraph, is not after it).
- List item rewritten in place: attaches, label. Rewritten and moved down one place: refused (suffix). Table row rewritten and moved: refused.
- Whole section replaced, same tag, same place, neighbours as they were: attaches, labelled. I think that is acceptable: it is the same place, the label says the text changed, the old text is shown, and the neighbours are as they were. A section replaced by another tag or placed elsewhere is refused.
- Same place but another tag: refused (the path no longer names that tag).
- Heading added just before the rewritten part, or the paragraph before it also rewritten: refused (prefix). Strict by design; it errs towards "Not on this version" as today.
- The part had an id and the id is gone: refused. The part kept its id and its text was rewritten: stays as before through layer 1 (existing behaviour), with no label (see limitations).
- Rewritten under a section that has an id: attaches, label.

## Proof of each criterion
1. `comments.test.mjs`, "T-0105 ... gives each revision its stated answer" and "draws the changed bubble differently ..." in `proxy` and `direct`: label text and title, grey class, computed style differs from the exact bubble, Show on page lights the part, Ask the agent sends one message quoting the recorded text and naming the thread.
2. The same table (`SPOT_CASES`), one revision per row; every existing test passes with the changes listed below.
3. The existing frame-messages test now expects the item keys `changed, from, fx, fy, n, resolved, steps`, and still checks no note text, label or thread id was received.
4. Suites, this worktree, final run: `npx tsc --noEmit -p .` ok; workers 36 files, 1,234 tests passed; smoke 158 passed; view 416 passed; browser (`vitest.browser.config.ts`) 24 files, 251 passed, 3 skipped (the screenshot describes); `shellcheck scripts/*` ok; `scripts/deploy-guard` ok (2 configs); `scripts/work-check lint` ok. After merge: the deploy's smoke and the founder's check on the ChatGPT thread are pending.

## Existing expectations that changed (spec changes)
In "the sketch's revisions on rendered pages" (`SKETCH_ANSWERS`):
- "risk" column 9, "the risk sentence rewritten", both pages: was O (rightly not attached), now R. The paragraph is rewritten in place under the same parent, which is the founder's case. The revised page now marks the rewritten `<p>` with the test's truth attribute so that the test can see the bubble is on it; and the label is asserted (`changedIn`).
- "summary" column 4, "one number in the summary edited", page with no ids: was F (not attached though the part is there), now R with the label. The same case with ids is unchanged (layer 1, no label).
- Every other cell, and every other test, is unchanged. The frame-messages key list gains `changed`. No assertion weakened; a new `[data-changed]` count is asserted in every cell.

## Limitations
- A paragraph inserted before a long (cut-quote) commented paragraph that was also rewritten in the same revision attaches to the inserted one, labelled "Text changed since" with the recorded text shown, only if the inserted paragraph shares at least half the words of the shorter text. Cannot be closed without storing more in the anchor.
- A long paragraph rewritten with few of the same words is refused (Not on this version, as today).
- Suggestion, not done: the layer-1 case "the text under a kept id was edited" is the same situation (same place, text changed) but is shown unlabelled and with a blue bubble, as before. Marking it would be a small follow-up.
- The T0098 screenshot describe (opt-in) now shows its "lost" thread 1 as attached and labelled, as that revision is a rewrite in place.
