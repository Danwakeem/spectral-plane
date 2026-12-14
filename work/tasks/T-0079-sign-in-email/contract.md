---
id: T-0079
title: Amend the sign-in design: combine accounts by verified email, and Apple is in
status: in-progress
objective: INIT-003
assignee: architect
reviewer: reviewer
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
risk: standard
---

## Objective
R-0012 (`docs/research/R-0012-more-ways-to-sign-in.md`) recommended Google only for now, no email, and linking only from a signed-in session. The founder has since said (2026-12-13):

- "I have an Apple developer account." So Apple brings no new charge and is wanted now, beside Google.
- "One person with several accounts it would be really great if we could detect same email and combine the accounts."

The executive told the founder the safe form of that and is taking it as the direction: combine automatically only when **both** providers state the email is verified; otherwise a person links by hand from a signed-in session. X is still undecided (the founder has not answered), so it stays last and optional.

Amend the design so the build tasks can be contracted. This is a design task: it changes the report and no product code. The session now has open network access, so read what R-0012 could not.

## Scope
- Add a dated section "Amendment 1 (2026-12-14)" to R-0012 and update the first lines, P1 to P4 and the build tasks to match; keep the earlier text where it still holds and strike only what the amendment replaces (say what changed). Keep the amendment short (aim: under 120 added lines). Mark outside claims **[read]** (address, date) or **[inferred]**.
- **Read now**, and correct R-0012 where it was inferred or from a search summary: Google's documentation on `email_verified` and on which addresses it is authoritative for (the known gap: a Google account made with a non-Gmail address, and Workspace domains), and whether a Cloud project for sign-in needs billing; Apple's on Sign in with Apple for the web (whether a website needs an App Store app or only an App ID and Services ID with a paid membership, the `email_verified` and `is_private_email` claims, that the email arrives only when the `email` scope is asked and what that does to the callback: `form_post`); GitHub's on reading a user's verified primary email (the `user:email` scope and `GET /user/emails`: today we ask for no scope; say what the person sees change on GitHub's consent page); X's pricing and whether it gives a verified email at all.
- **The combining rule, exactly.** When a sign-in arrives from provider B with a verified email that equals the verified email stored for an account reached through provider A: what "verified" must mean per provider (which claim, and for Google which extra condition, if any, makes the claim trustworthy enough); how emails are compared (case, and no cleverness with dots or plus-tags unless you can justify it); what is stored (the address, or only a keyed hash of it, and why); when the stored email is refreshed; what happens when a person later changes their email at a provider; what happens when the email matches **two** accounts (two existing accounts of the same person made before this ships: merge, or ask, or leave); and that an identity is always found first by the provider's stable identifier, with email used only to decide whether a **new** identity joins an existing account.
- **Takeover analysis.** For each pair of providers, how an attacker who does not control the victim's mailbox could get an identity with the victim's verified address, and why the rule stops it; the recycled-address case (a mailbox given up and registered by someone else); a suspended account (FDN-045: suspension must not be escaped or spread wrongly by combining); the founder's house account. State the residual risk plainly and whether the founder should have a way to turn automatic combining off (a flag).
- **What a person sees:** on first sign-in with a second provider that combines ("You signed in with Google; this is the same account as your GitHub sign-in" or silence: recommend), on `/keys` and an Account page, and when an Apple private relay address or X means no combining.
- **Merging two existing accounts** (pages, keys, allowed agents, limits): design it only if the rule can produce that case; otherwise say it cannot and why.
- Carry the three corrections of `work/tasks/T-0075-sign-in-providers/verification.md` into the amended build tasks, and re-order the tasks: provider interface and `identities` (with the email column or hash), Google, Apple, the Account page with manual linking, privacy page and verification, X last and optional. Each task says what it needs from the founder (console set-up, secrets through the deploy's secret store, never through chat).
- Decisions left for the founder, numbered and few (X in or out; anything the reading turned up that costs money or needs their account).
- Out: product code, `infra/`, creating any account or resource, passkeys.

## Acceptance criteria
1. The combining rule is stated precisely enough to test, with the takeover analysis per provider pair and the residual risk.
2. Every fact R-0012 marked unread about Google, Apple and GitHub is now read with its source, or is listed as still unread with the reason.
3. The build tasks are re-ordered with acceptance criteria and founder steps; the T-0075 review's corrections are in them.
4. `scripts/work-check lint` passes; only R-0012 and this task's directory change.

## Budget / stopping condition
About 80 tool steps. If the reading shows that a provider's verified-email claim cannot be trusted for combining, say so and exclude that provider from automatic combining rather than weakening the rule.
Review rounds: 0
