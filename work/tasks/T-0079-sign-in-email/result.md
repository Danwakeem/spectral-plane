---
task: T-0079
author: architect
---

## Summary

`docs/research/R-0012-more-ways-to-sign-in.md` is now revision 2, with a section "Amendment 1 (2026-12-14)" (A1 to A8) after the first lines. The first lines, the summary, P1 to P4, §2, §4, §5, §7, §8 and §9 are updated; replaced text is struck through, not removed. It informs founder decisions and decides nothing. No product code, `infra/`, script or governance file changed. No account or resource was created and nothing was spent.

- **The combining rule (A2).** An identity is always found first by (`provider`, `subject`). Email only decides where a **new** identity is placed. It joins an existing account with no question only if exactly one account has the same stored address, one side of the pair is Google with an address ending in `@gmail.com`, the account has no identity of that provider, it is not the house account, its owner has not switched matching off, and the flag `sign-in-email-join` is on. Every other match gets a new account and an offer to link by signing in with the other way.
- **This is narrower than the direction in the contract** ("both providers state the email is verified"), by the contract's own stopping condition. Google's page says its `email_verified` is not authoritative outside Gmail and Workspace, because "ownership of the third party email account may have since changed". GitHub's and Apple's claims are that same kind: checked once. So one side must be the mailbox's host speaking now, and only Google with Gmail says that of itself. The wider rule is offered as D1: B.
- **Per provider.** Google: trusted as the host for `@gmail.com` only; Workspace (`hd`) and other addresses carry an email but never trigger automatic combining. GitHub (`user:email`, the primary and verified entry of `GET /user/emails`) and Apple (`email_verified` true and `is_private_email` not true): trusted as the second side only, against a Gmail-hosted Google identity. X: never (its `confirmed_email` is undefined in its documentation).
- **Stored:** a keyed hash of the lower-cased address (`HMAC-SHA-256` with a new Worker secret `EMAIL_MATCH_KEY`), never the address. Refreshed at every sign-in of that identity.
- **Residual risk (A3).** Someone who could once read the person's Gmail, and used that to verify the address on their own GitHub or Apple account, can enter the person's account here or have the person land in theirs. The rule does not stop it. A visible notice, removal that ends sessions, a switch for each account and the flag limit it.
- **Apple with an email (A4):** the `email` scope forces `form_post`. One route accepts a `POST` from `https://appleid.apple.com`, reads no cookie, and answers `303` to the ordinary `GET` callback; no `SameSite=None` cookie.
- **Merging (A6):** the rule never merges. An empty second account is absorbed during a manual link; two accounts that both hold something are not merged.
- **Build tasks (§7)** re-ordered: interface and `identities` with the email columns; Google and the rule; Apple; Account page (then the flag goes on); privacy page and brand verification; X last and optional. Each lists the founder's steps. The three corrections of T-0075's review are in tasks 1 and 4 as C1 to C3, and three of its suggestions in tasks 2 and 4.
- **Decisions for the founder (A8):** D1 the rule, D2 X in or out, D3 confirm the Apple account is the paid program, D4 asking for email.

Confidence: high for what the providers' pages say (read today as text, quoted). Medium for the `form_post` relay, which rests on the cookie standard and is shown only by task 3's browser test. The residual risk is a judgement, stated as one.

## Acceptance criteria

1. **The rule is precise enough to test, with the takeover analysis per pair and the residual risk** → A2 (the table of what "verified" means, rules 1 to 4, comparing, storing, refreshing, two matches, the schema), A3 (the table by pair, both directions, the recycled address, suspension, the house account, the residual risk, the flag). Task 2's acceptance lists one test for each condition.
2. **Every fact R-0012 marked unread about Google, Apple and GitHub is now read with its source, or listed as still unread with the reason** → A1, "Read for Amendment 1" in §8, and §9 as updated: struck lines are read; the list under "Still unread or unsettled" gives the rest.
3. **The build tasks are re-ordered with acceptance criteria and founder steps; the review's corrections are in them** → §7; C1 in tasks 1 and 4, C2 in task 4, C3 in task 1.
4. **`scripts/work-check lint` passes; only R-0012 and this task's directory change** → see "How to verify".

## How to verify

```sh
scripts/work-check lint
git diff --stat origin/main...HEAD   # R-0012, this file, and the contract
grep -n "^### A[1-8]\." docs/research/R-0012-more-ways-to-sign-in.md
# the quotations can be checked against the pages listed in §8, "Read for Amendment 1"
# Apple's capability table: the marks are in the HTML of the row "Sign in with Apple"
curl -s https://developer.apple.com/help/account/reference/supported-capabilities-ios | grep -o 'Sign in with Apple</p> </td>.\{0,160\}'
```

## Limitations and follow-ups

- **The amendment is longer than the contract's aim:** about 160 lines net against 120. The takeover table, the per-task acceptance lists and the list of sources take the extra.
- **Still unread or unsettled (§9):** whether Apple's console sets up a Services ID with no app in the App Store (two of Apple's pages disagree; only the founder's account can show it); a sentence from Google that a sign-in client needs no billing account, and that `email` is a non-sensitive scope; whether Google's brand verification costs anything; X's smallest credit purchase and what "confirmed" means; whether GitHub ever checks a verified address again, or lets one address be verified on two accounts. The rule assumes the worse answer for GitHub.
- **Not tried:** that a browser sends the `Lax` state cookie on the `GET` that follows Apple's cross-site `POST` and our `303`. If task 3's browser test shows it does not, Apple needs another design and the task stops.
- **Google's console steps in §2 are still from memory;** the menu names may differ.
- The older sources of §8 were read on 2026-12-13 through a tool that summarises; today's were fetched and read as text.
- Tool steps used: about 40 of 80.

## Proposals

- `AGENTS.md`, "What matters now": the three boundaries do not name sign-in. Once accounts can be combined, "who can enter an account" is a fourth thing a review should block on. I did not change the file.
- A build contract for task 2 should quote A2's rule and A3's table in full, so the reviewer tests the rule and not a summary of it.
