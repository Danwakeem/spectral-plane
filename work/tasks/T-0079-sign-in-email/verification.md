---
task: T-0079
reviewer: reviewer
reviewed_head: 6301aa6c9ef4a02627310bbb9d8572147ce3b08c
verdict: pass-with-notes
---

## Scope

`git diff --numstat origin/main...HEAD` (merge base `c242593`): `docs/research/R-0012-more-ways-to-sign-in.md` (+200 −38), `work/tasks/T-0079-sign-in-email/contract.md` (+41), `result.md` (+52). Nothing else: `git diff origin/main...HEAD --stat -- workers packages infra scripts AGENTS.md .opencode` is empty. No product code changed.

This is a design task (`risk: standard`). I tried to break the combining rule (A2, A3) for each provider pair in both orders of sign-up, checked the suspended and house accounts, the "exactly one match" condition, the keyed hash, the switch and the flag, and the Apple `form_post` relay (A4) against `workers/api/src/app.ts`. I checked the code citations, that the T-0075 review's corrections reach the build tasks, and spot-checked four [read] quotations against the live pages (fetched as text; treated as data).

## Criteria

1. **The rule is precise enough to test, with the takeover analysis per pair and the residual risk** → holds, with one understatement (correction 1 below). A2's rule 1 to 4 and its table are testable as written; task 2's acceptance lists one test per condition. A3 covers each pair, both directions, the recycled address, suspension and the house account, and states the residual risk.
2. **Every fact marked unread about Google, Apple and GitHub is read with its source, or listed as still unread with the reason** → holds. A1 and §8 "Read for Amendment 1" give the sources; §9 lists what is still unread (Apple's Services ID without an App Store app, Google's billing sentence, GitHub re-checking) with reasons.
3. **Build tasks re-ordered with acceptance criteria and founder steps; the review's corrections are in them** → holds. §7 order is interface, Google, Apple, Account page, privacy, X. Each task has "Needs you" and an acceptance list; secrets go through the Worker's secret store by the founder's hand.
4. **`scripts/work-check lint` passes; only R-0012 and this task's directory change** → holds. `work-check: 75 task(s) ok`; the diff is the three files above (this file is added by the review).

### Spot-checks of [read] claims (fetched 2026-12-14)

| Claim | Page | Holds |
| --- | --- | --- |
| Google authoritative only for `@gmail.com`, or `email_verified` with `hd`; otherwise "ownership of the third party email account may have since changed" (A1) | developers.google.com/identity/gsi/web/guides/verify-google-id-token | yes, word for word |
| GitHub: no scope gives public information only; `user:email` "Grants read access to a user's email addresses" (A1) | docs.github.com …/scopes-for-oauth-apps | yes |
| Apple: `email_verified`/`is_private_email` are a string or a Boolean; `email` is the real or the proxy address (A1) | developer.apple.com …/signinwithapplejs/authorizationi/id_token (data form) | yes. The page also says `email_verified` is false for "Sign in with Apple at Work & School" users, which the rule already treats as no email. |
| X: "User: Read" $0.010 per resource; no minimum spend (first lines) | docs.x.com/x-api/getting-started/pricing | yes |

### Claims about our code

| Report | Code | Holds |
| --- | --- | --- |
| Form rule refuses any `Origin` but ours, `app.ts:351-352` | `formOf`, line 352 | yes |
| State cookie `Lax`, `:118` | `stateCookie` | yes |
| `finishSignIn` refuses unless the state cookie equals `state` | `app.ts:428-433`: `sent === null … !same(sent, given)` → failed | yes |
| House account found by the GitHub identity | `capabilities.ts:1115` compares `HOUSE_GITHUB_ID` with `session.githubId` | yes |

### The narrowing to Gmail-hosted Google: justified

The founder's direction was "both providers say verified". Google's page says, for every non-Gmail, non-Workspace address, that its own `email_verified` only means Google checked the address once, "however ownership of the third party email account may have since changed". GitHub's verification is one click on a mailed link (A1) and Apple says only that it "verifies that the email address works", with no word on re-checking; so both are the same kind of claim Google itself calls not authoritative. Two such claims can both come from someone who is not the person today: a lapsed domain bought by someone else, a former employer's mailbox reassigned. Under the wider rule (D1: B) that person, who really does control the mailbox now, enters the account of the address's earlier owner (GitHub ↔ Apple, in either order). Requiring one side to be Gmail, which Google says it hosts and never reissues, removes exactly that case. Excluding Workspace goes beyond what Google's page says (it calls Workspace authoritative), and the report marks that reason [inferred]; it is sound for the same reason: Google is authoritative about the current holder, not about whoever verified the address on GitHub before. The narrowing follows the contract's stopping condition and the wider rule is still offered to the founder. Justified.

### Takeover, tried pair by pair

- **Gmail Google ↔ GitHub or Apple, victim first:** the attacker needs a GitHub or Apple identity with the victim's Gmail address marked verified, so needs to have read that mailbox once. Disclosed as the residual risk.
- **Same pair, attacker first:** the attacker's account gets the hash first; the victim's first Google sign-in lands in it. Disclosed (A3, "Both directions").
- **GitHub ↔ Apple, Workspace, non-Gmail Google, relay, X:** neither side is `email_hosted`, so rule 3 never fires. Holds. Dots, plus-tags and `googlemail.com` do not match, so a variant spelling verified elsewhere never joins.
- **Exactly one match:** two matches lead to step 4 and nothing is merged. Someone could add a second match to stop a legitimate join; that costs the person a click, nothing more.
- **Rule 1:** an existing identity never moves by email, so the hash refresh cannot pull an identity out of an account.
- **Suspended account:** not escaped (the new identity joins and is refused), not spread (only a brand-new identity joins). See suggestion on poisoning.
- **House account:** never gains an identity by email (rule 3). Holds.
- **Keyed hash:** a copy of the database alone gives no address; with the key, addresses are easy to guess (they are low-entropy), so the key is the protection, which the report implies. Changing the key means new identities stop matching, so a person may get a second account until they link by hand (A6 absorbs it); "nothing breaks" is fair.
- **Switch and flag:** the flag fails closed and stays off until task 4. The switch has the gap of correction 1.

### Apple's `form_post` relay (A4): no login-CSRF or code-injection hole

The relay route reads no cookie and changes nothing; it turns a `POST` into the `GET` callback, which still requires `__Host-oauth-state` to equal `state` (`app.ts:428-433`). A page of another site cannot set or read a `__Host-` cookie, so it cannot make a victim's browser finish a sign-in with the attacker's code (code injection) or start one on the attacker's account (login CSRF): the forged `state` never matches the victim's cookie, and a browser with no state cookie is refused. A non-browser client posting to it gets only a `303`. The code then sits in the `GET` address, as GitHub's does today, and the finishing page is `no-referrer` and the code single-use. The `Origin` check on the relay is therefore not what keeps it safe (correction 4).

## Blocking issues

None. The three boundaries (keys, take-down, the viewer) are untouched and no product code changed. The amendment is about 160 net lines against an aim of 120: a note, not a blocker.

## Corrections the build contracts must carry

1. **An attacker who joins by email can lock the person out, and can hide the notice** (A3 residual risk; task 4). In the victim-first case the attacker's GitHub or Apple joins the person's account. Inside it, as designed, they can dismiss the notice of A5, switch matching off, and remove the person's own Google way; C2 then ends the person's sessions, and with matching off the person's next Google sign-in makes a new account. They then hold the pages and keys alone. The residual-risk sentence should say "enter your account and lock you out", and task 4 should add: a session opened through a way added by email cannot remove an older way, change the switch, or dismiss the notice; the notice is dismissed only from a session of an older way. Acceptance: through a stand-in, a session of an email-joined identity is refused all three.
2. **The notice names the other way by its name** (A5; tasks 2 and 4). In the attacker-first case the person lands in the attacker's account and reads "this is the same account as your GitHub sign-in". Show the matched way's display name (for example the GitHub login) so a person who does not recognise it presses Remove. Same for the "added because its address matched" notice.
3. **The three corrections of T-0075 are carried** (checked): C1 in task 1 (no fallback to `accounts.github_id`) and task 4 (removing GitHub clears it; tested with the old store query), C2 in task 4, C3 in task 1 (`INSERT OR IGNORE` after deploy, and the link check also reads `accounts.github_id`). Two of the review's suggestions are in too (the flag hides the button, not the route; the hop does not spend the state). Task 4 must also apply C1 when A6 absorbs an empty account: `accounts.github_id` is cleared on the empty account before it is set on the surviving one (the unique index), in one batch.
4. **Apple's relay must not depend on the `Origin` value, and must be tried in Safari** (task 3). Under the Fetch standard a cross-origin `POST` from a page whose referrer policy is `no-referrer` carries `Origin: null`; I could not read Apple's policy (its authorize page answered 403 here). Since the state check is the protection, the relay may accept `https://appleid.apple.com` or `null` without opening anything. The repository's browser tests run Chromium only (`chromium.launch()` in every `workers/view/browser-test/*.test.mjs`), while most people signing in with Apple use Safari: the founder's own Apple sign-in in task 3 should be done in Safari on an iPhone or Mac, and is the real proof that the `Lax` state cookie arrives on the `GET` after the `303`.
5. **Compare ASCII addresses only** (A2, task 2). Lower-casing with JavaScript's `toLowerCase` maps some non-ASCII letters to ASCII (the Kelvin sign U+212A becomes `k`). Gmail addresses are ASCII; treat any address with a non-ASCII character as none, and lower-case only `A`-`Z`. Acceptance: a GitHub address that differs from a Gmail address only by such a character does not match.

## Suggestions

- **Suspension poisoning.** Rule 3 binds a matching new identity to a suspended account for good. Someone who once read a person's Gmail could make a GitHub account with that address, get it suspended, and so stop that person ever signing in with Google here. It needs the same access as the residual risk; refusing without storing the identity, or noting it in A3, would do.
- **The binding cookie's rationale in §4** is still the one T-0075's review called overstated (the state check already stops a foreign code); task 4's contract should state the binding's real job, as that review suggested.
- **The "offer" of rule 4** shows the house account's address match to anyone with that verified address. A5 accepts the leak generally; it may be worth not showing the offer when the match is the house account.
- The amendment is about 160 net lines against an aim of 120; the takeover table and per-task acceptance lists are worth their lines.

## What I could not verify

- Apple's referrer policy and `Origin` on its real `form_post` (its page refused this session), and whether a `Lax` cookie is sent on the `GET` after a cross-site `POST` and `303` in Safari; both rest on task 3's real sign-in.
- Whether GitHub re-checks a verified address or allows one address on two accounts (the report says the same and assumes the worse answer).
- The Apple capability table and the Gmail help page on non-reuse were not re-fetched; I checked four other [read] claims.
