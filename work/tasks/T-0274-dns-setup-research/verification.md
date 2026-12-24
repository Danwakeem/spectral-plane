---
task: T-0274
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: 8681adcd5ea027b17596718b811a4cdd17f2dfc0
verdict: pass-with-notes
---

# T-0274 verification, round 2

Both blocking findings of round 1 are resolved. Nothing new is blocking. Four small suggestions.

## The blocking findings of round 1

1. **The main risk of C: resolved.** §4 has a new part, "The main risk: the domain is not ours", and it is summary point 8. It says that whoever
   controls the domain's DNS can receive the host's session cookies, and can begin and complete the hand-over themselves; why the cookie's
   attributes, the `Origin` check, the form token and the code's binding do not help; that "live" is checked only about daily; and that an ordinary
   session there means the whole account. It holds for all three designs. The limits are marked as candidates, and the note says what they leave:
   the controller can still act, inside that space, as any member who signs in there. It is now an open choice put before "(a) or (c)", and the first thing step 5 settles.
2. **The S15 quotation: resolved.** Every quoted passage matches the page's text. Summary point 3 says "asks for a fee" and calls it one party's
   allegation. The dismissal is marked as a search summary, not opened. I opened one of its two pages (Domain Name Wire, 2025-02-25): it
   confirms the settlement and the joint motion to dismiss. It gives neither the filing date nor "with prejudice"; those rest on the search summary, as marked.

## The suggestions of round 1

| Suggestion | Now |
| --- | --- |
| GitHub's wildcard rule | Correct; the quotations match the page |
| "Worth knowing" on `SameSite` | Correct; the Chromium 158 result is credited to the review, with its limit. (c)'s advantage is now a second line for a missing sandbox header |
| Rules for the hand-over | All added, as candidates |
| Cloudflare ignores `state` | Added; a value inside the signed `redirect_uri` is a candidate |
| "Cannot" for Google | Corrected in the summary and §4 |
| Order of steps, "a day's work" | The trial by hand is step 1; the estimate is gone |
| "A third of websites" | Says "the websites W3Techs surveys" and "IONOS's parent group" |
| Quota threshold | Added; matches Cloudflare's page |

## Suggestions (not blocking)

- `result.md`, "Questions for the founder", still has the old list: detection as "step 1", and no question on what a session on a customer's host may
  reach. The note's list is the right one.
- Open choice 5, "the two protect a session from a published page equally in normal use", rests on Chromium alone. §4 says so; the choice does not.
- The hand-over's own state cookie must be `SameSite=Lax` (as `__Host-oauth-state` is today), or it is not sent when the browser returns. The note
  gives the rule for `Strict` cookies but does not draw this conclusion.
- Limit 3 (sessions end when the domain stops being live) acts only when our check notices, so up to about a day late. The short life is the real bound.

## The other checks

- Nothing is presented as a decision. "Which this note does not recommend" (choice 4) is a recommendation, and reads as one.
- Money: all steps are still $0 as documented, and anything that charges is left to the founder. The steps run smallest first.
- **Contract criteria:** 1 met: the six questions are answered, and the summary (eleven points) carries the main risk. 2 met:
  `scripts/work-check lint` prints `269 task(s) ok`, exit 0.

## Round 1 (reviewed head 58024cc1927a434570c116b38715e5cc75c92f2e, verdict `fail`)

Record in commit 77af32d. Two blocking findings: the DNS controller's access to sessions was missing, and a quotation was not in S15. I opened S1,
S3, S4, S5, S7, S8, S9, S10 (one of three pages), S12, S13, S15, S16, S17, S20, S22 (through a summarising fetch), S29 and S32; apart from the points
above they say what the note says. The description of today's design was right against both Worker READMEs and `DOMAIN_CAP = 50`.

In round 2 I compared the changed passages with the saved text of S4, S15, S16 and S32 from the same day, and opened the Domain Name Wire page of S37.
Not opened in either round: S2, S6, S11, S14, S18, S19, S21, S23 to S28, S30, S31, S33 to S36, and S37's Bloomberg Law page.
