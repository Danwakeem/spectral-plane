---
id: T-0105
title: A comment stays on its part when only the part's text changed
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: standard
---

## Objective
The founder, 2026-12-15, with a screenshot from ChatGPT: they commented "Can you make this shorter?" on a paragraph with no id; the agent rewrote the paragraph in version 2; the thread then showed "Not on this version" and lost its bubble. That is T-0098's rule working as written (the fingerprint no longer matches, and "a wrong match is worse than none"), but the case "the comment asked for this very text to change" is the common one. Proposed by the executive and accepted by the founder: "Yes, keep it attached and mark it 'text changed since'". This amends R-0016 §4.4 / founder decision C2 for this one case.

Read T-0098's `result.md` and `verification.md` (`work/tasks/T-0098-comment-bubbles/`), R-0016 §4.4 with T-0093's correction 1, `finderOf` and its callers in `workers/api/src/page-preview.html`, and the revision-case tests in `workers/view/browser-test/comments.test.mjs`.

## Scope
- **A new last step in the finder.** When the existing layers (id checked against the fingerprint; path with matching `look` and `twins`; quote with context and occurrence) find no sure match, try the part's stored position: the stored path resolves to exactly one element in the version shown, that element has the stored tag, and no other element in the page carries the stored fingerprint (so the content has not simply moved elsewhere; if it has, the existing layers already follow it). Then the thread is attached to that element and marked **"Text changed since"** (in place of "Not on this version"), with its bubble drawn in a visibly different style from an exact match (reuse the design tokens; say which). If the path does not resolve, resolves to a different tag, or the stored path was by id and that id is gone, the thread stays "Not on this version" as today.
- **Honest about the weaker match.** The "as recorded" quotation still shows the text the comment was written on, so the person can see what changed. The label has a title/accessible text saying the part is in the same place but its text is not what the comment was written on.
- **Wrong-match cases must stay refused or be clearly labelled.** Think through and test: a paragraph inserted before the commented one among same-tag siblings (the path now points at a different paragraph: say what the rule does and why that is acceptable or how it is refused, for example by requiring the sibling count under the parent to be unchanged, or the neighbours' fingerprints to match; pick the strictest rule that still keeps the founder's case); the commented element deleted and its next sibling sliding into its place; a list or table row reordered; a whole section replaced. The founder's case (same position, text rewritten, nothing else moved) must attach.
- **What the frame is sent is unchanged in kind** (paths, positions, numbers, a resolved flag, and at most one more flag for the changed style). Never note text, labels or thread ids. Finding still uses `getElementById` and child walks only on an inert parse; no selector or markup built from stored strings.
- "Ask the agent" and the thread list treat a "Text changed since" thread as attached ("Show on page" works).
- Tests (Chromium, both host shapes; waits on locators and events only): the founder's case attaches with the label and the different bubble; each wrong-match case above gives the stated answer; every existing revision-case test still gives its existing answer unless this contract changes it (list any expectation that changes and why: these are spec changes). README and `founder-checks.md` in this task's folder; a screenshot of the label and bubble (390 wide, light and dark).
- **T-0103 (view sizing) is changing `page-preview.html` in parallel (sizing code only).** Keep changes local to the finder, the thread label and the bubble style.
- **Never change a file in another task's folder under `work/tasks`.** Stage files by name.
- Out: the server, tools, stored anchor grammar, the public viewer, flags, governance files; re-anchoring a comment in storage (the stored anchor is never rewritten).

## Threat model
- A hostile or careless revision could make a comment appear on a part it was not written on. The label says the text changed, the recorded quotation is shown, and the agent is still told to act only on the thread the person names, quoting the recorded text. No tool call or chat message follows from a match.
- No change to the frame's sandbox, policy or byte-0 order. No timers in product code (FDN-027).

## Acceptance criteria
1. A comment on a part with no id whose text is rewritten in place in a later version stays attached, shows "Text changed since" and a distinct bubble (browser test, both host shapes).
2. The wrong-match cases give the answers stated in the result, each with a test; existing revision tests are unchanged except as listed.
3. The frame still receives no note text, labels or thread ids (existing test extended to the new flag).
4. `npx tsc --noEmit -p .`, the workers, smoke and view projects, `npx vitest run --config vitest.browser.config.ts`, `shellcheck scripts/*`, `scripts/deploy-guard` and `scripts/work-check lint` pass with no assertion weakened. After merge: the deploy's smoke passes and the founder sees the label on their ChatGPT thread.

## Budget / stopping condition
About 90 tool steps. Stop and report if the founder's case cannot be kept without also attaching a comment to a different paragraph after an insertion.
Review rounds: 2
