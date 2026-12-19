---
task: T-0176
author: worker
---

## Summary
Four review follow-ups: Accept now needs a display name (the invite page already asked for one; a direct Accept post skipped it), a grantee's limit refusal says it is the owner's limit, the `edits` match count is one linear pass, and one README sentence.

## What was built
- `packages/core/src/capabilities.ts`
  - `acceptInvite`: a person with no display name, on a link that would be offered, gets `{outcome: "needs_name"}` and nothing is spent. Every other case (unusable, own, already, public) is decided as before, so a dead link answers a nameless person exactly as a named one.
  - `limitRefusal(…, byGrantee)`: when the page's owner is not the caller (revise, picture), the message reads "the owner of this page has reached their limit of …", with no account, no login and no number. The owner's own message is unchanged.
  - `occurrences(text, needle)`: Knuth-Morris-Pratt, one pass, returns the first place and the count, overlaps counted as `indexOf(at + 1)` did.
- `workers/api/src/app.ts`: the Accept post answers `needs_name` with the same name step the page draws (`offerPage`), no redirect.
- `workers/view/README.md`: `<!-->` and `<!--->` are empty comments that end at once.
- `workers/api/README.md`: one bullet in the invite section.
- Tests: `page-invites.test.ts` (2), `page-roles.test.ts` (1), `revise-edits.test.ts` (1).

## Two deliberate differences from the contract text
1. **No new detour or second step.** The invite page already shows the choose-a-name step inline (no redirect, no address-keeping needed; the sign-in cookie keeps the address only for signed-out people). The gap T-0168 named was that a direct Accept post skipped it. So the fix is in Accept, and it reuses that step. Nothing new accepts addresses (the stop condition did not arise).
2. **Counting by KMP, not "stop at the second match".** The refusal message says "occurs K times" and an existing test pins "2 times"; stopping at the second match would make K wrong for 3 or more. KMP counts all matches, same overlaps, in one pass, so every answer and message is unchanged and the cost is linear. A needle that is almost present (the other quadratic case of `indexOf`) is also linear.

## Threat model
1. **No open redirect, no swapped link.** There is no redirect: the name step is drawn in the answer of `POST /invite/<secret>` with the secret from the address that post went to, as the existing step does. Test: "an Accept posted by a person with no display name…" (`location` is null; the form posts to the same invite).
2. **Nothing accepted, spent or revealed by the detour.** Same test: no grant, `used_at`/`used_by` null, the answer is byte-equal to what opening the page shows that person (no more than the page already shows); an unusable link gives the nameless person the same bytes as a named one; signed-out is untouched (existing tests). Decline needs no name: "a person with no display name who declines…".
3. **Limit message reveals nothing.** "tells a grantee it is the owner's limit…": no owner id, name, key, "this account" or any digit, for a day limit and a storage limit; the owner's message is asserted unchanged.
4. **Same count answers.** "count the places of oldText as before…": zero, one, two, three, overlaps ("aa" in "aaa", "aba" in "ababa"), and 500,000 characters with a 100,000-character oldText (400001 matches) and an almost-matching one, under 10 s (it takes well under 1 s).

## Acceptance criteria
1. Name first, then accept, list shows the name; named person unchanged; nothing spent by the detour: `page-invites.test.ts`, the two new tests plus every existing one.
2. Limit message: `page-roles.test.ts`, the new test.
3. Count answers and 500,000-character case: `revise-edits.test.ts`, the new test; the existing tests there pass unchanged.
4. Existing tests pass; no expectation changed.
5. Commands: below.

## Existing test expectations changed
None.

## Verification (in the worktree)
See the final report for the commands in order with their result lines.

## Not verified or left out
- The grantee wording for the "pages" limit is written but unreachable (a grantee never creates a page).
- Browser check is this session's older Chromium; CI is the final browser check.
