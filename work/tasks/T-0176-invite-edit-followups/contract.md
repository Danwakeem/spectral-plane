---
id: T-0176
title: Follow-ups from review: a display name before accepting an invite, clearer limit wording, faster match counting, one README line
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
Four small notes left by the independent reviews of T-0167, T-0168 and T-0172 (board card "Review follow-ups"). None blocked a merge; the founder asked for the remaining follow-ups to be done (2026-12-19).

## Scope
1. **Display name before accepting.** A person who has not yet chosen a display name can accept an invite, and then shows in the owner's Sharing list without a name (T-0168 verification, suggestions). Make the invite flow use the existing choose-a-display-name step first: the invite page (or the Accept post) sends a person with no display name to that step and brings them back to the same invite afterwards. Reuse the existing step and its address-keeping; do not build a second one. Decline needs no name.
2. **Limit wording.** When a grantee's action on a shared page is refused because the page's owner is at a limit (T-0166 verification), the message should say it is the owner's limit, not the grantee's, without naming the owner's account. Wording only; the rule does not change.
3. **Match counting.** `editsOf` / `editedHtml` in `packages/core/src/capabilities.ts` count occurrences of `oldText` in a way that is quadratic for a long, very repetitive text (T-0167 verification). Make the count linear (stop at the second match; advance past overlaps the same way as today so the "exactly once" answer does not change for any input). No behaviour change.
4. **README line.** In `workers/view/README.md`, the "Plain text is not checked" paragraph says a comment "ends only at `-->` or `--!>`"; add that `<!-->` and `<!--->` are empty comments that end at once, as in a browser (T-0172).
- Out: who may see older versions of a shared page; the double click on Accept; anything about organizations; any new feature.

## Threat model
1. The display-name detour must not become an open redirect or let an invite link be swapped: the return address is the same invite path the person arrived on, validated the way the existing address-keeping validates it, and never taken from a request field an attacker controls.
2. The detour must not accept the invite, spend it or reveal the page's title or owner before the person presses Accept; a signed-out person and an unusable link answer exactly as today.
3. The limit message must not reveal the owner's account id, login or usage numbers to a grantee.
4. The counting change must give the same accept/refuse answer as before for every input, including overlapping matches (for example oldText "aa" in "aaa").

## Acceptance criteria
1. A signed-in person with no display name who opens a live invite is taken to the display-name step and, after choosing a name, lands on the same invite and can accept; the owner's access list then shows that name. A person who already has a name sees the invite as today. Workers tests show both, and that nothing is accepted or spent by the detour.
2. A workers test shows the grantee's limit message and that it carries no owner id, login or number; the owner's own message is unchanged.
3. Workers tests show the count answers for: zero, one, two, overlapping matches, and a 500,000-character repetitive text with a long `oldText` finishing well within the test timeout; every existing test in `revise-edits.test.ts` passes unchanged.
4. Every existing test passes; any expectation you must change is listed in result.md with the reason.
5. `npm run build:app` (fresh, after your last source change), `npx tsc --noEmit -p .`, `npm run lint:react`, `npx vitest run --project workers`, `npx vitest run --project view`, `npx vitest run --project smoke`, then the WHOLE browser suite `npx vitest run --config vitest.browser.config.ts` (LES-035: rebuild first, whole suite, report that order), and `scripts/work-check lint` pass.

## Budget / stopping condition
About 100 tool steps. Stop and report if the existing display-name step cannot return to an arbitrary in-app address without widening what addresses it accepts beyond the invite path.
Review rounds: 2
