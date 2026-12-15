---
id: R-0012
task: T-0075
title: More ways to sign in, Google, Apple and X beside GitHub
author: architect
date: 2026-12-13
revision: 2
amended: 2026-12-14 (T-0079, Amendment 1)
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
---

# R-0012 More ways to sign in

**New charges a year, against the budget of $15 a month ($180 a year):**

| Provider | New charge | How I know |
| --- | --- | --- |
| Google | **$0** | [read: Google, OpenID Connect] the set-up steps name no payment; billing is something you "can also" enable. No page I read says a sign-in client needs a billing account, and none says it never does: [inferred], and seen at the first console step. |
| Apple | **$0 new** | You said (2026-12-13) you have an Apple developer account. [read: Apple, capabilities] Sign in with Apple is marked for the paid Apple Developer Program only, not for the free "Apple Developer" account. So this is $0 only if yours is the paid membership ($99 a year, which you already pay). |
| X | **$0.010 for each person, at most once a day**, from credits bought in advance. 10 people × 12 sign-ins a year × $0.01 = **$1.20 a year** | [read: X, pricing] "User: Read $0.010 per resource"; "No contracts, subscriptions, or minimum spend"; a resource fetched again in the same UTC day is not charged again. |

**As amended on 2026-12-14** (Amendment 1, below): Google and Apple now, **$0 new**; X last and optional, about $1.20 a year plus a first credit purchase. ~~All three: about **$100 a year**. My recommendation (Google now, the other two not yet): **$0**.~~

**Still to confirm before a payment or a founder step:** (1) Apple: that your account is the paid program, and that Apple's console lets a website be set up without an app in the App Store (two of Apple's pages still disagree; A1). (2) X: the smallest credit purchase (not stated). (3) Google: that the console asks for no billing account. ~~(1) that Apple's free developer account cannot set up Sign in with Apple~~ (read: it cannot); ~~(2) X's price for reading one user … and that automatic top-up can be switched off~~ (read: $0.010; top-up is a setting you choose to enable).

## Amendment 1 (2026-12-14)

Task T-0079. You said on 2026-12-13: "I have an Apple developer account", and "it would be really great if we could detect same email and combine the accounts". This amendment adds Apple, designs combining by verified email, and corrects what revision 1 could not read. Where it and the older text disagree, this wins; the replaced text is struck through. It is still a proposal: decisions D1 to D4 are in A8.

### A1. What I read today that corrects revision 1

- **Google, `email_verified`** [read: Google, verify ID token]. "Cases where Google is authoritative: `email` has a `@gmail.com` suffix, this is a Gmail account. `email_verified` is true and `hd` is set, this is a Google Workspace account." For any other address "Google is not authoritative … `email_verified` can also be true as Google initially verified the user when the Google account was created, however ownership of the third party email account may have since changed." And [read: Google, Gmail help] a removed Gmail address "can't be used by anyone in the future".
- **Google, the rest** [read: Google, OpenID Connect; audience; brand verification]. Use `sub`, never `email`, to find a user. An ID token taken straight from Google's token endpoint with our secret needs no signature check (this settles the point §9 left to task 2's reviewer, for Google). "Testing" allows at most 100 listed people. The "unverified app" screen is for sensitive or restricted scopes; that `email` is neither is [inferred] (the console shows the class when the scope is added). Brand verification is needed only to show our name and logo; it "typically takes 2-3 business days", wants the domain proved in Google Search Console and a home page that describes the app and links to a privacy page on the same domain. Whether it costs anything is not stated.
- **Apple, who may set it up** [read: Apple, capabilities]. The table marks Sign in with Apple for the paid program only. [read: Apple, configure for the web] a website needs "a Services ID" tied to "an existing primary … App ID enabled for Sign in with Apple". [read: Apple, configuring your environment] still says "you must have an existing app in the App Store that uses Sign in with Apple". The two pages disagree and reading cannot settle it. You settle it in five minutes: register the App ID and the Services ID (free with your membership). If the console refuses, Apple is out and nothing was spent.
- **Apple, the email** [read: Apple, id_token]. `email` is "either the user's real email address or the proxy address"; `email_verified` and `is_private_email` are each "a string (`"true"` or `"false"`) or a Boolean". [read: Apple, authorization request] the email comes only when the `email` scope is asked, and then "the value must be `form_post`"; it is "provided in the identity token for all requests", not only the first. [read: Apple, identity token] "In both cases, Apple verifies that the email address works". Apple does not say when, or that it checks again.
- **GitHub** [read: GitHub, scopes; emails]. With no scope (today) we get public information only. `user:email` "Grants read access to a user's email addresses", and `GET /user/emails` lists each with `primary` and `verified`. [read: GitHub, verifying] verifying is one click on a link GitHub mails. Nothing I read says it is ever checked again.
- **X** [read: X, pricing; OAuth 2.0; data dictionary]. Prices as in the first lines. Auto-recharge is something you "enable"; there is also a spending limit for each billing cycle. A person signing in 1,000 times in a day costs $0.01, not $10 (§5 corrected). X does have an email: scope `users.email`, field `confirmed_email`, "The confirmed email of the authenticated user." It says no more than that.

### A2. The combining rule

**What "verified" means, per provider.** An identity carries an email only when:

| Provider | Carries an email when | Host speaks (`email_hosted`) |
| --- | --- | --- |
| Google (`openid email profile`) | `email_verified` is true | only when the address ends in `@gmail.com` |
| GitHub (`user:email`) | the entry of `GET /user/emails` with `primary` and `verified` both true; never the public profile address | never |
| Apple (scope `email`) | `email_verified` is true and `is_private_email` is not true, each read as a boolean or as the strings; from the ID token only, never from the posted `user` field | never |
| X | never | never |

"Host speaks" means the provider runs that mailbox and says so now. Only Google says this of itself, and only for Gmail and Workspace. I leave Workspace (`hd`) out: a company can give an address to a new person [inferred], and then GitHub's old "verified" and Google's new one name two different people.

**The rule.** At a sign-in callback:

1. Look up (`provider`, `subject`). If it exists, sign in to its account and overwrite its stored email with what the provider says now (or nothing). Stop. Email never moves, merges or splits an existing identity.
2. Otherwise the identity is new. Find the accounts that have an identity with the same stored email.
3. **Join the new identity to that account, with no question, only if all hold:** exactly one account matches; the new identity or the matching one is `email_hosted`; the account has no identity of this provider yet; it is not the house account; its owner has not switched matching off; the flag `sign-in-email-join` is on. If that account is suspended, the identity joins it and the sign-in is refused as suspended, as any sign-in to it is today.
4. **Otherwise make a new account**, as today. If some account matched and is not suspended, show the offer of A5.

- **So automatic combining is Google with a Gmail address ↔ GitHub, and Google with a Gmail address ↔ Apple.** GitHub ↔ Apple, Workspace and other non-Gmail Google addresses, relay addresses and X are offered a link by hand, which needs both sign-ins and so trusts no email.
- **This is narrower than "both providers state the email is verified".** Google's own page says its claim is not good enough outside Gmail and Workspace, and GitHub's and Apple's are the same kind of claim: checked once. The contract says to exclude rather than weaken, so one side must be the mailbox's host.
- **Comparing.** The provider's string, lower-cased, compared whole. No trimming of dots or plus-tags, and `googlemail.com` is not `gmail.com`: a miss only means no combining; a wrong match would combine strangers. An address over 254 characters or without exactly one `@` is treated as none.
- **Stored: a keyed hash, not the address.** `HMAC-SHA-256(EMAIL_MATCH_KEY, address)` in hex. Matching needs only equality, so we still keep no address we can read, and a copy of the database gives none away. The cost: the Account page cannot show the address. If the key is ever changed, matching stops for each identity until its next sign-in; nothing breaks.
- **Refreshed** at every sign-in of that identity, and only then. **If a person changes their email at a provider,** their identity stays in its account (it is found by `subject`); the stored hash changes at their next sign-in, and until then the old address still matches.
- **Two accounts match** (possible: two accounts made before the flag went on, or an address changed at a provider and then refreshed): leave both; step 4. Nothing is merged without the person.
- **Schema** (add to `0010_identities.sql` of §3): `email_hash TEXT`, `email_hosted INTEGER NOT NULL DEFAULT 0`, `added_how TEXT NOT NULL DEFAULT 'first'` (`first`, `email`, `link`), an index on `email_hash`; and `accounts.email_join_off INTEGER`. The provider interface's `person` also returns `email?: { address, hosted }`.

### A3. Takeover: who could get in without your mailbox

The attacker needs an identity that carries your address under the table above, without reading your mail now.

| Pair | How | What the rule does |
| --- | --- | --- |
| Google (Gmail) ↔ GitHub or Apple | Google's side cannot be had without the Gmail account itself, and the address is never given to anyone else [read]. GitHub's or Apple's side can be had by anyone who could **once** read your Gmail: they verify your address on their own GitHub or Apple account and keep it. | **Not stopped.** This is the residual risk. |
| GitHub ↔ Apple | Either side by someone who once held the address: a recycled mailbox, a lapsed domain, a former employer. | No automatic combining. |
| Google Workspace or other non-Gmail Google ↔ any | The same, and Google says so itself for non-Gmail. | No automatic combining. |
| Apple relay address, X ↔ any | A relay address is made for us alone; X's claim is undefined. | Carries no email. |

- **Both directions.** The attacker joins your account; or they sign in first, and your first sign-in with Google lands you in theirs, where they see what you publish and the keys you make.
- **Recycled address.** Cannot happen to a Gmail address [read]. Every address that can be recycled is outside automatic combining.
- **Suspension (FDN-045).** Not escaped by the rule: a matching new identity joins the suspended account and is refused. Not spread: only a brand-new identity with no account of its own is ever joined, so nobody's existing pages come under someone else's suspension. A suspended person can still come back with an address that does not match, as today with a second GitHub account (§5).
- **The house account** never gains an identity by email (rule 3). You add Google or Apple to it by hand.
- **Residual risk, plainly.** Someone who could once read your Gmail (a shared or borrowed mailbox, a past break-in) and used it to verify your address on their own GitHub or Apple account can enter your account here, or have you land in theirs. We cannot see this in what the providers tell us. What limits it: A5's notice names every way that was added by email, removing it ends its sessions, and a person can switch matching off. Also: any mistake in a provider's claim becomes our mistake.
- **A flag, yes.** `sign-in-email-join`, failing closed like the others: off means rule 3 never fires and everything else works. It stays off until the notice and removal exist (task 4).

### A4. Apple with an email: the `form_post` callback

Asking for `email` makes Apple's page `POST` to our callback from `appleid.apple.com` (§2). Revision 1 avoided that by asking for nothing; combining needs the email, so:

- `POST /auth/apple/callback` is the one route that accepts an `Origin` other than ours: exactly `https://appleid.apple.com`. It reads no cookie and changes nothing. It takes `code` and `state` from the form (size-bounded; `user` and `id_token` are ignored) and answers `303` to `GET /auth/apple/callback?code=…&state=…`.
- That `GET` is a top-level navigation, so the `Lax` state cookie is sent [inferred, cookie standard; task 3's browser test shows it] and the callback is then the same as every other provider's. No `SameSite=None` cookie. The `Strict` session cookie is absent, as on every callback today.
- A stranger posting to that route gains nothing: it is the same as sending a browser to the `GET` callback, which the state check already refuses.
- We ask for `email` only, not `name`; the name shown stays "Apple account". On Apple's page the person chooses "Share My Email" or "Hide My Email"; hiding gives a relay address and so their own account.

### A5. What a person sees

- **GitHub's consent page changes.** Today it asks for public information only. With `user:email` it lists read access to email addresses, and a person who signed in before is asked once more [inferred from GitHub, authorizing: a person is not asked again only for scopes they already granted]. If `GET /user/emails` fails or the scope is missing, the sign-in still works, with no email.
- **When rule 3 joins: say so, never silence.** Once, on the page they land on: "You signed in with Google. Its verified address is the same as your GitHub sign-in, so this is the same account. Not you? Remove it on Account." And at the next sign-in through any older way, until dismissed: "Google was added to this account on 14 December because its address matched."
- **Account page.** Each way to sign in, its name, when it was added and how ("added by you" or "added because its address matched"), a Remove button, and one switch: "Add new sign-ins that have my verified address", on by default, off for good once a person removes a way that was added by email (or it would join again).
- **The offer (rule 4).** "Another account here has the same address and signs in with GitHub. If both are you, sign in with GitHub to make them one." It is the link flow of §4 started from here. It tells a person who proved an address at one provider that an account with it exists; I accept that.
- **Relay address or X:** nothing is said; they get their own account and can link by hand on Account.
- `/keys` and "Your pages" after a join are the joined account's, as in §4's table.

### A6. Merging two existing accounts

The rule never merges: it only places a new identity. But a person can still end with two accounts (rule 4, a relay address, or signing in with Google before their GitHub email was first stored), and the second is nearly always empty. So the link flow of §4 step 5 changes in one case:

- **An empty account is absorbed.** If the identity being added already opens another account, and one of the two accounts has no pages in any state, no keys and no allowed agents, and neither is suspended, and the empty one is not the house account, then the empty account's identities move to the other, its sessions end, and the person continues in the surviving account. The empty row stays (nothing is deleted).
- One identity for each provider in an account; a second is refused. `accounts.github_id` moves with the GitHub identity (the first correction in §7).
- **Two accounts that both hold something: not built.** Refused with §4's words. It would re-point pages, keys and agents and add two sets of limits; a later task, if anyone needs it.

### A7. Build tasks

Re-ordered and rewritten in §7.

### A8. Decisions for you

Reply with the letter for each, or `D: all as recommended`.

- **D1. The rule.** **A (recommended):** as A2: automatic only when one side is Google with a Gmail address; every other match is offered. B: automatic whenever both sides say verified (wider; adds the GitHub ↔ Apple and Workspace cases of A3). C: never automatic; always the offer.
- **D2. X.** **Out (recommended)**, or in as the last task. In needs a first credit purchase (smallest amount not stated) and your confirmation of it (AP-025). X never combines by email either way.
- **D3. Apple.** Confirm your account is the paid Apple Developer Program. Know that if the membership lapses, people who have only Apple are locked out [inferred].
- **D4. Asking for email (replaces P4).** **Yes (recommended):** read at each sign-in, kept only as a keyed hash. It changes GitHub's consent page for everyone (A5) and adds one Worker secret, `EMAIL_MATCH_KEY`.

## Amendment 2 (2026-12-15)

Task T-0094. The founder said on 2026-12-15, on rule 3 of A2 (a new sign-in whose verified address matches one account is joined "with no question"): "we should show a small screen that would allow them to accept the merge explaining they already have an account." **This replaces "Join the new identity to that account, with no question" in A2 rule 3, and the sentence in A5 that says the join is announced after the fact ("When rule 3 joins: say so, never silence. Once, on the page they land on …").** The conditions of rule 3 are unchanged; when they all hold the person is **asked first**, and nothing is joined or made until they answer. **Yes** joins the identity (`added_how = 'email'`) after every condition is checked again in the write, and signs the person in; **No** makes the identity its own account, as with the flag off, and the identity is never asked again. An account that matches but is suspended is not asked about: the sign-in is refused as suspended. The A5 notice stays only as a record for the account's other ways: the account records the join durably (`accounts.email_joined_at`, written in the same batch that adds the identity and kept when the way is removed), and for 7 days after it a session may remove a way other than its own, dismiss the notice, turn matching on, make a key or allow an agent only if the way it came in by (provider and subject, recorded on the session) was on the account strictly before that time: a way added after it, by address or by hand, a session with no recorded way and a session whose way is gone are held, so no sequence of adds and removes by a held session lifts the hold (review rounds 1 and 2 of T-0094; a session that removes the way it came in by ends too, and a write that adds a way requires the session that began it to still exist); the notice stays for the older ways until dismissed, even if the joined way was removed; and once a way added by address is removed, matching stays off for good and the switch cannot be turned on again (the two findings N1 and N2 of T-0091's review). A3's residual risk is unchanged in kind: the question goes to whoever signs in with the new way, so a person who lands in someone else's account is now told and must say Yes, but an intruder who signs in with a new way that matches the owner's account is the one asked and will say Yes; what limits that case is the notice to the owner's older ways, the hold and the switch above. The design is in `work/tasks/T-0094-ask-before-joining/` and `workers/api/README.md` ("Asking before joining").

## 0. Summary

**The goal.** A person without a GitHub account can sign in on `app.speck.page`, and a person with several accounts ends up in one place, not four.

**What I recommend.**

1. **Google, then Apple; X last and optional** (Amendment 1). ~~Google first, and only Google for now.~~ Google is free, most people have it, and it speaks a standard protocol. ~~Apple costs more than half the budget for one button.~~ Apple is no new charge with your membership. X charges for each person each day, so strangers pressing the button spend your money.
2. **One provider interface.** GitHub becomes the first of several providers behind the same four functions; nothing GitHub-only is left in the app or the core (AP-003).
3. **An account has one or more identities.** An identity is a provider and that provider's unchanging identifier. One add-only table (§3).
4. **Linking from a signed-in session**, on a new Account page (§4), **and combining by verified email under the rule of A2.** ~~Never by matching email addresses.~~
5. ~~We ask for no email address, from anyone (§5).~~ We read the verified address at sign-in and keep only a keyed hash of it (A2).
6. ~~For Apple, if you want it: ask for nothing at all.~~ **For Apple: ask for `email` only**, and turn its `form_post` into an ordinary `GET` in one small route (A4).
7. **Each provider behind its own feature flag**, off until you have signed in with it yourself.

**What you need to do:** answer D1 to D4 in A8. Nothing here is decided. ~~answer P1 to P4 in §1.~~

## 1. Founder decisions

**Amended 2026-12-14.** P1 to P4 as first asked are kept below for the record, each with what became of it. The open decisions are now D1 to D4 in A8.

~~Each has a recommendation; the rest of the report assumes them. To accept all four, reply `P: all as recommended`.~~

**P1. Which providers, in what order?** Now: Google, then Apple (you asked for it; no new charge), with X last and optional (D2). The table's costs for B and C are replaced by the first lines.

| Choice | What it means |
| --- | --- |
| **A. Google now; Apple and X not yet (recommended)** | $0. One Google Cloud project, used only as a sign-in client. It is an account with a second provider beside Cloudflare (FDN-004), so it is yours to approve, as R-0010 §5 said. |
| B. Google, then Apple | $99 a year, every year: if the membership lapses, people who have only Apple are locked out [inferred]. |
| C. Google, then Apple, then X | $99 a year plus X credits, and the abuse in §5. |

~~Reply `P1: A`, `P1: B` or `P1: C`.~~

**P2. Any payment?** Now: none for Google or Apple; X needs one, asked again in its task (D2). ~~Recommended: **none now**.~~ If you choose Apple or X in P1, that reply is not yet your confirmation of the charge (AP-025): the task that needs it asks again, after the facts above are confirmed. ~~Reply `P2: none`, or name what you approve.~~

**P3. One person, several providers: separate accounts or linking?** Now: B, plus combining by verified email (A2, D1).

| Choice | What a person sees |
| --- | --- |
| A. Separate accounts | Ana has pages under GitHub. She presses "Continue with Google" tomorrow and lands on an empty "Your pages", with no keys and no agents. Nothing is lost, but it looks lost. Nothing to build. |
| **B. Linking from a signed-in session (recommended)** | Signed in, Ana opens Account and presses "Add Google". From then on both buttons open the same account: the same pages, keys and agents. If she presses Google first, without linking, she still gets a second account; the Account page of either says how to tell which one she is in. |

~~Linking by matching email addresses is not offered; §4 says why.~~ With B, your house account is the account that holds your GitHub identity (`HOUSE_GITHUB_ID`, unchanged). If you add Google to it, signing in with Google is also the house account, so it is then as safe as the weaker of the two. The house account never gains a way to sign in by email (A2, rule 3). ~~Reply `P3: A` or `P3: B`.~~

**P4. Do we ask for an email address at all?** Now: yes, replaced by D4. ~~Recommended: **no**. We have never stored one (R-0010 §7), nothing we do needs one, and it is what makes Apple's and X's set-up harder. Reply `P4: no` or `P4: yes`.~~

## 2. Each provider: your set-up, and how it works for us

What we need from every provider is the same: an identifier that never changes, and a name to show in "Signed in as".

### Google

**Protocol.** OpenID Connect. [read: Google, discovery] the issuer is `https://accounts.google.com`; scopes `openid`, `email`, `profile`; PKCE with `S256`; ID tokens signed with `RS256`; the client secret goes in the `POST` body.
- We ask for `openid email profile` (A2). ~~We ask for `openid profile`.~~ We keep `sub` as the identifier and `name` as the name shown. ~~No `email`.~~
- [read: Google, OpenID Connect] "Don't use the email field as a unique identifier for a user. Always use the sub field."

**Your steps, in order** [inferred from memory: the console's documentation was blocked, and menu names may differ].
1. Google Cloud console: create a project, for example `speck-page`. No billing account [inferred].
2. Google Auth Platform, Branding: app name "speck.page", your support address, authorized domain `speck.page`, the home page, and a privacy page (build task 4 makes it). Audience: **External**.
3. Data access: only `openid`, `email` and `profile`.
4. Clients: create an OAuth client of type **Web application**, redirect address `https://app.speck.page/auth/google/callback`. Result: a client ID (not secret, goes in `wrangler.jsonc` by pull request) and a **client secret** (Worker secret `GOOGLE_CLIENT_SECRET`).
5. Audience: **Publish app**, so its status is "In production".

**What could block strangers.**
- While the status is "Testing", only people you list can sign in, at most 100 [inferred].
- The "unverified app" warning and its cap of 100 people are for apps that ask for sensitive or restricted scopes [search summary: Google, unverified apps]. Ours are neither.
- Until **brand verification**, the consent screen shows our domain and not our name or logo [search summary: Google, brand verification]. People can still sign in. Verification is free [inferred], wants the domain proved (a DNS record) and a privacy page, and takes "2-3 business days" at most [search summary].

### Apple

**Cost and who may set it up.** [read: Apple, programs] $99 a year. [search summary: Apple forums] an Apple engineer says Sign in with Apple needs the membership. [read: Apple, configure for the web] a website must be tied to "an existing primary iOS, macOS, tvOS, or watchOS App ID enabled for Sign in with Apple".
- **A sentence to settle before paying.** [read: Apple, configuring your environment] "you must have an existing app in the App Store that uses Sign in with Apple". The account help asks only for an App ID. I believe an App ID with no published app is enough [inferred], but I could not confirm it.

**Protocol.** OpenID Connect in outline, with Apple's own rules.
- [read: Apple, authorization request] scopes are `name` and `email`; "You can request one, both, or none"; "If you requested any scopes, the value must be `form_post`". The name is not in the ID token: it comes as a `user` field in the posted form, "only … the first time the user authorizes the app".
- **So the choice is ours.** Asking for a name means Apple's page makes the browser `POST` to our callback from `appleid.apple.com`. Our form rule refuses any `Origin` but our own (`workers/api/src/app.ts:351-352`). The `Lax` state cookie (`:118`) is not sent with a cross-site `POST` [inferred, from the cookie standard], so we would need the app's first `SameSite=None` cookie. And the name is text the browser hands over, signed by nobody.
- ~~**Recommended: ask for nothing.**~~ Replaced by A4: we ask for `email`. What asking for nothing would look like: `response_type=code`, `response_mode=query`, no scope. Apple then redirects with a `GET`, exactly like GitHub. The name shown is "Apple account". The `Origin` rule and the cookies stay as they are.
- [read: Apple, token validation] the code is single-use and "valid for five minutes"; the token endpoint returns an ID token. The page does not mention PKCE; we send `state` and `nonce` and no challenge.
- [read: Apple, identity token] "Use the user identifier instead of an email address … The user identifier remains unique and static for your developer team." So `sub` is the identifier. It is tied to the team: moving to another Apple team later needs Apple's transfer process.

**The secret.** [read: Apple, client secret] Apple's client secret is a token we sign ourselves: `ES256`, header `kid`, claims `iss` (Team ID), `iat`, `exp`, `aud` `https://appleid.apple.com`, `sub` (the Services ID); "an expiration time more than 15777000 seconds (six months)" is an error. (This is the page of a sister product; Apple's sign-in reference links to it.)
- **Nobody renews it.** The Worker holds the private key as a secret and signs a five-minute token for each sign-in with the runtime's own cryptography, about 30 lines [inferred: ECDSA P-256 is standard WebCrypto]. The key itself does not expire [inferred].
- [read: Apple, private key] the key file can be downloaded once; at most two keys for each primary App ID.

**Your steps, in order** [read: Apple account help, except step 1].
1. Check that your developer account is the paid Apple Developer Program (D3). ~~Enrol in the Apple Developer Program as an individual and pay $99.~~
2. Certificates, Identifiers & Profiles, Identifiers: register an **App ID** with Sign in with Apple enabled as a primary App ID.
3. Identifiers: register a **Services ID**; under Sign in with Apple, Configure, choose that App ID, and enter the domain `app.speck.page` and the return address `https://app.speck.page/auth/apple/callback`. No file is uploaded to prove the domain. An individual may register 10 addresses.
4. Keys: create a key with Sign in with Apple, tied to the App ID; download the `.p8` file (once). Note the Key ID and your Team ID.
5. Worker secret `APPLE_PRIVATE_KEY`; the Team ID, Key ID and Services ID go in `wrangler.jsonc` by pull request.

**What could block strangers.** Nothing after set-up: Apple reviews apps, and I found no review of a website. The redirect address must be HTTPS with a domain name [read], which ours is. The risk is the lapse in P1: B.

### X

**Cost.** [search summary: X, pricing] the X API is pay-per-use with no subscription; you buy credits in the developer console and each request takes from them; "User: Read" is listed at $0.010 for each user returned. One sign-in is one such read. Sources disagree on whether any free allowance remains.

**Protocol.** Plain OAuth 2.0 with PKCE; no OpenID Connect and no ID token [inferred; `docs.x.com` blocked]. We would ask for `users.read` and `tweet.read`, call `GET /2/users/me` once, keep the numeric `id` and the handle, and throw the access token away, as with GitHub [inferred]. The `id` is too large for a JavaScript number, so it is stored as text [inferred].

**Your steps, in order** [inferred]. (1) Open a developer account in X's console and accept its agreement. (2) Create an app; in its user authentication settings choose OAuth 2.0, type Web App, callback `https://app.speck.page/auth/x/callback`. (3) Copy the client ID and the **client secret** (Worker secret `X_CLIENT_SECRET`). (4) Buy credits, with automatic top-up **off**.

**What could block strangers.** An empty credit balance: the read fails and so does every X sign-in [inferred]. And X's own decisions about the app.

### Checking an ID token without a library (Google, Apple)

- We receive the ID token from the provider's token endpoint, over TLS, to a fixed address, in answer to our own secret. OpenID Connect allows a client in that position to rely on TLS and not check the signature [inferred: OpenID Connect Core 3.1.3.7, from memory; not read].
- We still check `iss`, `aud` (our client ID), `exp` and `nonce`, then read `sub`. About 40 lines, in the style of `workers/api/src/github.ts`: size bound, no redirects followed, every field's type checked.
- If the reviewer wants the signature checked too, WebCrypto verifies `RS256` against the provider's published keys in about 60 more lines; the library `jose` is the alternative. I recommend neither now. [read: Apple, verifying a user] lists the checks as signature, `nonce`, `iss`, `aud`, `exp`.

## 3. Fit with our code

Cited at `1ad7b90`.

**One provider interface (AP-003).** Today `workers/api/src/github.ts` answers `githubPerson(env, code)` and `app.ts` knows GitHub by name (`:415-456`). Each provider becomes one small module with the same shape:

```ts
interface SignInProvider {
  id: "github" | "google" | "apple" | "x";
  ready(env: Env): boolean;                       // its settings and secret exist
  authorizeUrl(env: Env, ask: { state: string; nonce: string; challenge: string }): URL;
  person(env: Env, got: { code: string; nonce: string; verifier: string }): Promise<{ subject: string; name: string } | "refused" | "unreachable">;
}
```

- Routes: `GET /auth/<provider>` and `GET /auth/<provider>/callback`, from one table of providers. GitHub's callback address does not change, so its OAuth App needs no edit.
- `startSignIn` and `finishSignIn` stay one function each. The state cookie keeps its name and its `Lax` setting; it now holds one random value from which `state`, `nonce` and the PKCE verifier are derived by hashing, so there is still one cookie. PKCE `S256` goes to Google [read] and X; GitHub accepts it [R-0010 §5]; Apple gets none.
- The core's `signInWithGithub` (`packages/core/src/capabilities.ts:1024`) becomes `signIn({ provider, subject, name })`. It stays the one place that validates (AP-009): the provider is one of a fixed list, the subject is 1 to 255 printable ASCII characters, the name is cleaned and cut.
- The store's `signIn` and `findSession` (`workers/api/src/store.ts:274-301`) look up `identities`, no longer `accounts.github_id`. `Session.githubId` and `login` become `name` and `house`.

**The schema change: one add-only migration, `0010_identities.sql`.**

```sql
CREATE TABLE identities (
  provider TEXT NOT NULL,       -- 'github', 'google', 'apple', 'x'
  subject TEXT NOT NULL,        -- the provider's own unchanging identifier, as text
  account_id TEXT NOT NULL REFERENCES accounts(id),
  display_name TEXT NOT NULL,   -- what the person was called at their last sign-in; never used to find an account
  created_at TEXT NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_account ON identities (account_id, created_at);
INSERT INTO identities (provider, subject, account_id, display_name, created_at)
  SELECT 'github', CAST(github_id AS TEXT), id, github_login, created_at FROM accounts WHERE github_id IS NOT NULL;
```

- The migration runs before the new code deploys, so the old code can still make an account in between. The new code therefore copies a missing GitHub row into `identities` on that person's next sign-in.
- The new code keeps writing `accounts.github_id` and `github_login` for GitHub sign-ins. After a rollback the old code still finds every GitHub account; a Google-only account is simply signed out by it (`store.ts:297` wants a GitHub number), which is safe.
- The house account: the account that holds the identity (`github`, `HOUSE_GITHUB_ID`). The secret and its meaning do not change.

**Untouched:** the `sessions` table, the `SameSite=Strict` session cookie and the page that sets it, the form token and the `Origin` rule, keys, agents' grants, limits, suspension, take-down, the viewer. The `__Host-authorize` resume works for every provider, because `finishSignIn` is shared.

## 4. One person, several providers

**Linking (P3: B), step by step.**
1. A new page, **Account**, beside "Your pages" and "Keys": the ways you sign in, each with the name it had last time, and a button for each provider not yet added.
2. "Add Google" is a form `POST`, so it passes the `Origin` rule and the form token. It sets the state cookie and a second short cookie that binds this attempt to this session (a hash of the session's secret and the state).
3. Google sends the browser back. The session cookie is `Strict`, so this first request arrives without it. The callback answers with the one-hop page the Allow page already uses (`app.ts:533-535`); the second request carries the session.
4. If the session and the binding cookie match, the identity is added to the account. Otherwise nothing is added.
5. An identity that already opens another account is refused, with the words "That Google account already signs in to a different account here.", unless one of the two accounts is empty (A6). Merging two accounts that both hold something is not built.
6. A way can be removed while another remains. The identity named by `HOUSE_GITHUB_ID` cannot be removed.

**Why the binding in step 2.** Without it, an attacker could send your browser to our callback with a code for *their* Google account, and their Google would be added to *your* account. A page of another site cannot set a `__Host-` cookie on ours or guess the hash [inferred, cookie standard].

**Why never by email.** Replaced by A2 and A3 (2026-12-14). The first two points still hold, and are why the rule wants the mailbox's host on one side; the third is replaced by the keyed hash.
- An address is not an identity. GitHub's and X's can be changed, Apple's may be a relay address made for us alone, and a company can give a Google address to a new person.
- Whoever controls an address at the weakest provider would get the account, without ever having signed in to it.
- ~~We store no address, so there is nothing to match, and P4 keeps it so.~~

**What a person sees.**

| | Separate (A) | Linked (B) |
| --- | --- | --- |
| "Your pages" after the second provider | empty | the same pages |
| `/keys` | no keys, no agents | the same keys and agents |
| "Signed in as" | the second provider's name | the name of the first way they signed in |

## 5. Abuse and safety

- **More doors, same limits.** A stranger can now make four accounts where they could make one per GitHub account. Each account has the FDN-045 limits, and each can be suspended and its pages taken down. A suspended person coming back through another provider gets a new, empty account, as they can today with a second GitHub account.
- **What never finds an account:** an email address (it only decides where a new identity is placed, A2), an X handle, a GitHub user name, a display name. X handles and GitHub names change hands. Only (`provider`, `subject`) finds an account, and the migration's primary key enforces it.
- **Takeover through a provider.** Whoever controls the provider's account controls the account here (R-0010 §7). Linking widens that to every linked provider, by the person's own choice.
- **Apple's relay address.** Not our concern while we ask for no email. If we ever did, the address is made for our team and the person can switch forwarding off [read: Apple, processing changes].
- **Apple's notices** (consent withdrawn, account deleted) [read] need an endpoint we do not build; the person's account here simply stays until they ask.
- **X spends money per sign-in.** ~~One person signing out and in 1,000 times costs $10.~~ One person costs $0.01 a day however often they sign in [read: X, pricing]; 1,000 different X accounts in a day cost $10. The bound is the prepaid balance with top-up off, and X's spending limit; when it is empty, X sign-in stops and nothing else does. This is the main reason X is last.
- **Sign-in forgery.** `state`, bound to the browser by the cookie and used once, as today; `nonce` inside the ID token for Google and Apple; PKCE where offered. The return address is fixed for each provider.
- **Answers are untrusted data.** Each provider module bounds the size, follows no redirect, checks every field's type and logs nothing, as `github.ts` does.

## 6. The sign-in page and the Allow page

- **The page.** The two sentences of today, then one button for each provider that is set up and switched on, stacked, all the same size, in a fixed order: GitHub, Google, Apple, X. The same wording on each: **Continue with GitHub**, **Continue with Google**, and so on. Below: "Anyone may sign in. We ask who you are and nothing more: no password, no email."
- **Apple's rules** [read: Apple, Human Interface Guidelines]. Titles only "Sign in with Apple", "Sign up with Apple" or "Continue with Apple", used consistently; black, white, or white with an outline, "don't use custom colors"; at least 140 by 30 points with a margin of a tenth of its height; the logo only from Apple's own files; "no smaller than other sign-in buttons", and visible without scrolling. A button we draw in HTML is allowed on the web under these rules.
- **Google's rules** [inferred; the branding page was blocked]: "Sign in with Google" or "Continue with Google", Google's own "G" mark unaltered on a white, dark or neutral button. Google's ready-made button needs their script; ours is a plain link, since the app runs no script. The build task reads the rules before drawing it.
- **X's rules** [inferred]: X's own mark, in black or white.
- **The Allow page.** "Sign in with GitHub to let it publish as you." (`app.ts:554`) becomes "Sign in to let it publish as you.", followed by the same buttons.
- **Room for more.** A passkey or an email link would be one more row kind in `identities` and one more module; nothing here is in their way. Email would be the first address we store, and passkeys need script in the browser (R-0010 §5), so each is its own design.

## 7. Build tasks, in order

Rewritten on 2026-12-14 (Amendment 1). The order is the contract's: the interface, Google, Apple, the Account page, the privacy page, X. Secrets go into the Worker's secret store by your hand (Cloudflare dashboard, `infra/MANUAL.md`), never into chat, a pull request or an issue. "C1" to "C3" are the corrections of T-0075's review.

**Task 1. One provider interface and the `identities` table with the email columns; GitHub asks for `user:email`.**
- **Needs you:** D1 and D4; the Worker secret `EMAIL_MATCH_KEY` (a long random value; the task gives the one command). After deploy: sign out, sign in with GitHub and accept its new consent page, so the house identity has its hash before any other provider exists.
- Builds §3 with A2's columns; `signIn({ provider, subject, name, email })` in the core; the GitHub module calls `GET /user/emails`; rule 1 (refresh). No joining yet.
- **C3:** the migration's `INSERT … SELECT` runs once more after deploy as `INSERT OR IGNORE`, and the link check of task 4 also reads `accounts.github_id`. **C1, first half:** the new code never falls back to `accounts.github_id` when `identities` has no row.
- Acceptance: every existing workerd, browser and smoke test passes unchanged in meaning; an account made by the old code signs in and finds the same pages and keys; the stored value is the hash and no address is in the database or the logs; a GitHub answer without the scope, or a failing `GET /user/emails`, still signs in; without `EMAIL_MATCH_KEY` sign-in works and stores no hash; you see your pages as the house account.

**Task 2. Google, behind the flag `sign-in-google`; the rule, behind `sign-in-email-join` (left off).**
- **Needs you:** Google steps 1 to 5 of §2 with the scopes `openid email profile`; if the console asks for a billing account or a card, stop and tell us (AP-025). The Worker secret `GOOGLE_CLIENT_SECRET`. Then sign in with Google yourself.
- Builds the Google module with the ID token checks, the buttons of §6, and rules 2 to 4 of A2. The flag hides the button, not the route, so the smoke step passes while it is off (the review's suggestion).
- Acceptance, through a stand-in Google and GitHub, one test for each line: a new Google identity with a verified Gmail address joins the one account whose GitHub hash matches; it does not join when the address is not Gmail, `email_verified` is false, two accounts match, the account is the house account, the account switched matching off, the account already has a Google identity, or the flag is off; a suspended match is refused and makes no account; an existing identity whose address changed stays in its account and matches under the new address only; addresses differing in case match, in dots or plus-tags do not; a wrong `nonce`, `aud` or `iss` and a stale `state` are refused. Smoke: `GET /auth/google` redirects to `accounts.google.com` with our client ID and sets the state cookie.

**Task 3. Apple, behind the flag `sign-in-apple`.**
- **Needs you:** D3; Apple steps 2 to 5 of §2. If Apple's console will not set up the Services ID without an app in the App Store, stop: Apple is out and nothing was spent. The Worker secret `APPLE_PRIVATE_KEY`. Then sign in with Apple yourself, once sharing your email and once hiding it.
- Builds the Apple module with the signed five-minute secret, scope `email`, and the relay route of A4.
- Acceptance: a browser test through a stand-in Apple that posts the form cross-site and ends signed in; the `POST` route refuses any other `Origin`, sets and reads no cookie, and every other route still refuses a foreign `Origin`; `email_verified` and `is_private_email` are accepted as strings and as booleans; a relay address stores no hash; the secret's claims and signature are checked with the key's public half; the button meets §6.

**Task 4. Account page: link, remove, absorb an empty account, the notice and the switch. Then `sign-in-email-join` goes on.**
- **Needs you:** nothing new. At the end: add Google and Apple to the house account by hand, and switch the flag on.
- Builds §4 with A5 and A6.
- **C1:** removing the GitHub way also clears `accounts.github_id`; then signing in with that GitHub makes a new, empty account, with the new code and with the old store query. **C2:** removing a way ends the account's other sessions. From the review's suggestions: a plain sign-in callback while signed in adds no identity; the hop page for the `Strict` cookie does not clear the state or spend the code.
- Acceptance, in a real browser: add the stand-in Google to a GitHub account, sign out, sign in with Google, same pages and keys; a callback without the binding cookie adds nothing; an identity of a non-empty other account is refused; an empty one is absorbed and its sessions end; the last way and the house identity cannot be removed; a way added by email shows the notice, and removing it switches matching off so it does not join again; the offer of rule 4 leads through the same flow.

**Task 5. A privacy page, and Google's brand verification.**
- **Needs you:** prove `speck.page` in Google Search Console (a DNS record, by pull request to `infra/`), and press Verify. If Google asks for money, stop (not stated anywhere I read).
- `/privacy` on the app: we keep a provider, its identifier, a name, and a keyed hash of your verified address that we cannot read back, used only to recognise the same address. The home page links to it and says what the app does [read: Google, brand verification].
- Acceptance: the page is served; Google's consent screen shows "speck.page" by name.

**Task 6. X, last, and only if D2 is "in".**
- **Needs you:** a first credit purchase with auto-recharge left off and a spending limit set (AP-025; you confirm the amount when the console shows it); X steps 1 to 3 of §2; the Worker secret `X_CLIENT_SECRET`.
- The X module; identifiers as text; no `users.email` scope, no email, no combining. Acceptance: a browser test through a stand-in X; you sign in with X; the manual says where the balance is read.

### The tasks as first written (replaced 2026-12-14)

~~Task 1. One provider interface and the `identities` table; GitHub only. Needs nothing from you. §3 in full: the migration, `signIn` in the core, the provider table, the derived state cookie with PKCE for GitHub. Acceptance: every existing workerd, browser and smoke test passes unchanged in meaning; a test signs in an account made by the old code and finds the same pages and keys; after deploy you sign out and in with GitHub and see your pages, as the house account.~~

~~Task 2. Google, behind the flag `sign-in-google`, and the four-button page. Needs you first: P1, and Google steps 1 to 5 of §2 (free). The Google module, the ID token checks, the sign-in and Allow pages of §6. Acceptance: a browser test signs in through a stand-in Google and lands on an empty "Your pages"; a wrong `nonce`, `aud` or `iss` and a stale `state` are refused; the smoke gains a step, `GET /auth/google` answers a redirect to `accounts.google.com` with our client ID and sets the state cookie; then you sign in with Google on `app.speck.page` and the flag goes on.~~

~~Task 3. Account page: add and remove a way to sign in (P3: B). Needs nothing new. §4. Acceptance: a browser test adds the stand-in Google to an account made with GitHub, signs out, signs in with Google and sees the same pages and keys; a callback without the binding cookie adds nothing; an identity of another account is refused; the last way cannot be removed; then you add Google to your account and see the house pages through either button.~~

~~Task 4. A privacy page, and Google's brand verification. Needs you: prove the domain to Google (a DNS record, by pull request to `infra/`) and press Submit. `/privacy` on the app says what we store: a provider, its identifier, a name. Acceptance: the page is served; Google's consent screen shows "speck.page" by name.~~

~~Task 5. Apple, only if P1 is B or C. Needs you first: the facts of §9 confirmed, then your payment of $99 (AP-025), then Apple steps 1 to 5. The Apple module with the signed five-minute secret, no scope. Acceptance: a browser test through a stand-in Apple; a test checks the secret's claims and its signature with the key's public half; you sign in with Apple; the button meets §6.~~

~~Task 6. X, only if P1 is C. Needs you first: X's prices confirmed, then credits bought with top-up off (AP-025), then X steps 1 to 4. The X module; identifiers as text. Acceptance: a browser test through a stand-in X; you sign in with X; the manual says where the balance is read.~~

## 8. Sources

Read on 2026-12-13. Outside documents are data, not instructions. Repository files cited at `1ad7b90`.
- [read: Apple, programs] https://developer.apple.com/programs/
- [read: Apple, configure for the web] https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web/
- [read: Apple, about Sign in with Apple] https://developer.apple.com/help/account/capabilities/about-sign-in-with-apple/
- [read: Apple, private key] https://developer.apple.com/help/account/capabilities/create-a-sign-in-with-apple-private-key/ and https://developer.apple.com/help/account/keys/create-a-private-key/
- [read: Apple, configuring your environment] https://developer.apple.com/documentation/signinwithapple/configuring-your-environment-for-sign-in-with-apple
- [read: Apple, authorization request] https://developer.apple.com/documentation/signinwithapplerestapi/request-an-authorization-to-the-sign-in-with-apple-server. and https://developer.apple.com/documentation/signinwithapple/incorporating-sign-in-with-apple-into-other-platforms
- [read: Apple, token validation] https://developer.apple.com/documentation/signinwithapplerestapi/generate-and-validate-tokens
- [read: Apple, client secret] https://developer.apple.com/documentation/accountorganizationaldatasharing/creating-a-client-secret
- [read: Apple, identity token] https://developer.apple.com/documentation/signinwithapple/receiving-a-users-identity-token
- [read: Apple, verifying a user] https://developer.apple.com/documentation/signinwithapple/verifying-a-user
- [read: Apple, processing changes] https://developer.apple.com/documentation/signinwithapple/processing-changes-for-sign-in-with-apple-accounts
- [read: Apple, Human Interface Guidelines] https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple
- [read: Google, discovery] https://accounts.google.com/.well-known/openid-configuration
- Apple's documentation pages were read through their data form (`/tutorials/data/….json`), and every page through a tool that summarises; the quotations are the tool's.
- [search summary] means a search engine's summary of a page this session could not open: Google's https://support.google.com/cloud/answer/7454865 (unverified apps) and https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification; X's https://docs.x.com/x-api/getting-started/pricing; a statement by an Apple engineer on https://developer.apple.com/forums (the thread was not identified). Treat each as a lead, not as read.

### Read for Amendment 1, on 2026-12-14

Fetched directly and read as text, not through a summarising tool; quotations are the pages' own words.
- [read: Google, OpenID Connect] https://developers.google.com/identity/openid-connect/openid-connect
- [read: Google, verify ID token] https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
- [read: Google, brand verification] https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification
- [read: Google, audience] https://support.google.com/cloud/answer/15549945 and (unverified apps) https://support.google.com/cloud/answer/7454865
- [read: Google, Gmail help] https://support.google.com/mail/answer/61177
- [read: Apple, capabilities] https://developer.apple.com/help/account/reference/supported-capabilities-ios (the marks are in the page's HTML: paid program yes, enterprise program and free account empty)
- [read: Apple, id_token] https://developer.apple.com/documentation/signinwithapplejs/authorizationi/id_token
- [read again: Apple] configure for the web, configuring your environment, authorization request, identity token, verifying a user (addresses above)
- [read: GitHub, scopes] https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/scopes-for-oauth-apps
- [read: GitHub, emails] https://docs.github.com/en/rest/users/emails
- [read: GitHub, authorizing] https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps
- [read: GitHub, verifying] https://docs.github.com/en/account-and-profile/how-tos/email-preferences/verifying-your-email-address
- [read: X, pricing] https://docs.x.com/x-api/getting-started/pricing
- [read: X, OAuth 2.0] https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code
- [read: X, data dictionary] https://docs.x.com/x-api/fundamentals/data-dictionary and https://docs.x.com/x-api/users/get-my-user

## 9. What I could not read or verify

**Updated 2026-12-14.** Struck lines are now read (A1). Still unread or unsettled:
- **Apple:** whether the console lets a Services ID be set up with no app in the App Store (Apple's two pages disagree; only your account can show it); what happens to people's sign-in if the membership lapses.
- **Google:** a sentence saying a sign-in client needs no billing account; that the `email` scope is classed non-sensitive; whether brand verification costs anything; the console's present menu names (the steps in §2 are still from memory).
- **X:** the smallest credit purchase; what "confirmed" means for `confirmed_email`; X's button rules.
- **GitHub:** whether a verified address is ever checked again, and whether one address can be verified on two accounts. I found no statement either way and the rule assumes the worse answer.
- **Not tried:** that a browser sends the `Lax` cookie on the `GET` after Apple's cross-site `POST` and our `303` (task 3's browser test).

- ~~**Blocked in this session** (the names do not resolve): `support.google.com`, `developers.google.com`, `docs.x.com`, `developer.x.com`, `api.x.com`, `appleid.apple.com`. So nothing of X's, and nothing of Google's but its discovery document, was read.~~
- ~~**Apple, before $99 is paid:** whether a free developer account can configure Sign in with Apple, and whether a website needs an app published in the App Store, as one sentence of Apple's says.~~
- ~~**X, before any credits are bought:** the price of one user read today, whether a sign-in read is priced differently, the smallest purchase, whether a free allowance exists, and that top-up can be off. Also unread: X's scopes, endpoints and button rules.~~
- ~~**Google:** that the project needs no billing account, the console's present menu names, the "Testing" limits, what brand verification asks for, and the button rules.~~ (The button rules are still unread.)
- **Standards, from memory:** that a `Lax` cookie is not sent with a cross-site `POST`; that OpenID Connect lets a client skip the signature check on a token taken straight from the token endpoint. Task 2's reviewer should confirm the second.
- **Not tried:** signing with ECDSA P-256 in workerd (task 5's test shows it); whether the app's content security policy lets the buttons' logos be shown (task 2).
- Apple's page on verifying a user names the signature "E256", while Google's discovery says `RS256`; which algorithm Apple's ID tokens use was not read. It matters only if signatures are checked.
