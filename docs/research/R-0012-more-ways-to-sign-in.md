---
id: R-0012
task: T-0075
title: More ways to sign in, Google, Apple and X beside GitHub
author: architect
date: 2026-12-13
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
---

# R-0012 More ways to sign in

**New charges a year, against the budget of $15 a month ($180 a year):**

| Provider | New charge | How I know |
| --- | --- | --- |
| Google | **$0** | [inferred] Google's pricing and help pages could not be read. I know of no charge for a sign-in client. |
| Apple | **$99 a year** ($8.25 a month, 55% of the budget) | [read: Apple, programs] "$99 annual membership". That sign-in on the web needs the membership is a [search summary], not read: the table that says so lost its marks (§9). |
| X | **About $0.01 for each sign-in, paid from credits bought in advance.** 10 people × 12 sign-ins a year × $0.01 = **$1.20 a year** | [search summary] of X's pricing page; the page itself could not be read. The smallest credit purchase is not known. |

All three: about **$100 a year**. My recommendation (Google now, the other two not yet): **$0**.

**Before any payment, someone must confirm what this session could not read:** (1) that Apple's free developer account cannot set up Sign in with Apple, and that the paid one can for a website with no app in the App Store; (2) X's price for reading one user, its smallest credit purchase, and that automatic top-up can be switched off; (3) that Google charges nothing and wants no billing account. Details in §9.

## 0. Summary

**The goal.** A person without a GitHub account can sign in on `app.speck.page`, and a person with several accounts ends up in one place, not four.

**What I recommend.**

1. **Google first, and only Google for now.** It is free, it is the provider most people have, and it speaks a standard protocol. Apple costs more than half the budget for one button. X charges for every sign-in, so a stranger pressing the button spends your money.
2. **One provider interface.** GitHub becomes the first of several providers behind the same four functions; nothing GitHub-only is left in the app or the core (AP-003).
3. **An account has one or more identities.** An identity is a provider and that provider's unchanging identifier. One add-only table (§3).
4. **Linking, from a signed-in session only.** "Add another way to sign in" on a new Account page. Never by matching email addresses (§4).
5. **We ask for no email address, from anyone** (§5).
6. **For Apple, if you want it: ask for nothing at all.** Apple then answers like the others, and its `form_post` never touches our `Origin` rule or cookies (§2).
7. **Each provider behind its own feature flag**, off until you have signed in with it yourself.

**What you need to do:** answer P1 to P4 in §1. Nothing here is decided.

## 1. Founder decisions

Each has a recommendation; the rest of the report assumes them. To accept all four, reply `P: all as recommended`.

**P1. Which providers, in what order?**

| Choice | What it means |
| --- | --- |
| **A. Google now; Apple and X not yet (recommended)** | $0. One Google Cloud project, used only as a sign-in client. It is an account with a second provider beside Cloudflare (FDN-004), so it is yours to approve, as R-0010 §5 said. |
| B. Google, then Apple | $99 a year, every year: if the membership lapses, people who have only Apple are locked out [inferred]. |
| C. Google, then Apple, then X | $99 a year plus X credits, and the abuse in §5. |

Reply `P1: A`, `P1: B` or `P1: C`.

**P2. Any payment?** Recommended: **none now**. If you choose Apple or X in P1, that reply is not yet your confirmation of the charge (AP-025): the task that needs it asks again, after the facts above are confirmed. Reply `P2: none`, or name what you approve.

**P3. One person, several providers: separate accounts or linking?**

| Choice | What a person sees |
| --- | --- |
| A. Separate accounts | Ana has pages under GitHub. She presses "Continue with Google" tomorrow and lands on an empty "Your pages", with no keys and no agents. Nothing is lost, but it looks lost. Nothing to build. |
| **B. Linking from a signed-in session (recommended)** | Signed in, Ana opens Account and presses "Add Google". From then on both buttons open the same account: the same pages, keys and agents. If she presses Google first, without linking, she still gets a second account; the Account page of either says how to tell which one she is in. |

Linking by matching email addresses is not offered; §4 says why. With B, your house account is the account that holds your GitHub identity (`HOUSE_GITHUB_ID`, unchanged). If you add Google to it, signing in with Google is also the house account, so it is then as safe as the weaker of the two. Reply `P3: A` or `P3: B`.

**P4. Do we ask for an email address at all?** Recommended: **no**. We have never stored one (R-0010 §7), nothing we do needs one, and it is what makes Apple's and X's set-up harder. Reply `P4: no` or `P4: yes`.

## 2. Each provider: your set-up, and how it works for us

What we need from every provider is the same: an identifier that never changes, and a name to show in "Signed in as".

### Google

**Protocol.** OpenID Connect. [read: Google, discovery] the issuer is `https://accounts.google.com`; scopes `openid`, `email`, `profile`; PKCE with `S256`; ID tokens signed with `RS256`; the client secret goes in the `POST` body.
- We ask for `openid profile`. We keep `sub` as the identifier and `name` as the name shown. No `email`.
- Google's guidance is to key accounts by `sub`, never by the address [inferred; not read].

**Your steps, in order** [inferred from memory: the console's documentation was blocked, and menu names may differ].
1. Google Cloud console: create a project, for example `speck-page`. No billing account [inferred].
2. Google Auth Platform, Branding: app name "speck.page", your support address, authorized domain `speck.page`, the home page, and a privacy page (build task 4 makes it). Audience: **External**.
3. Data access: only `openid` and `profile`.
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
- **Recommended: ask for nothing.** `response_type=code`, `response_mode=query`, no scope. Apple then redirects with a `GET`, exactly like GitHub. The name shown is "Apple account". The `Origin` rule and the cookies stay as they are.
- [read: Apple, token validation] the code is single-use and "valid for five minutes"; the token endpoint returns an ID token. The page does not mention PKCE; we send `state` and `nonce` and no challenge.
- [read: Apple, identity token] "Use the user identifier instead of an email address … The user identifier remains unique and static for your developer team." So `sub` is the identifier. It is tied to the team: moving to another Apple team later needs Apple's transfer process.

**The secret.** [read: Apple, client secret] Apple's client secret is a token we sign ourselves: `ES256`, header `kid`, claims `iss` (Team ID), `iat`, `exp`, `aud` `https://appleid.apple.com`, `sub` (the Services ID); "an expiration time more than 15777000 seconds (six months)" is an error. (This is the page of a sister product; Apple's sign-in reference links to it.)
- **Nobody renews it.** The Worker holds the private key as a secret and signs a five-minute token for each sign-in with the runtime's own cryptography, about 30 lines [inferred: ECDSA P-256 is standard WebCrypto]. The key itself does not expire [inferred].
- [read: Apple, private key] the key file can be downloaded once; at most two keys for each primary App ID.

**Your steps, in order** [read: Apple account help, except step 1].
1. Enrol in the Apple Developer Program as an individual and pay $99 [inferred: Apple checks your identity; allow two days].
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
5. An identity that already opens another account is refused, with the words "That Google account already signs in to a different account here." Merging two accounts is not built; it is a later task if anyone needs it.
6. A way can be removed while another remains. The identity named by `HOUSE_GITHUB_ID` cannot be removed.

**Why the binding in step 2.** Without it, an attacker could send your browser to our callback with a code for *their* Google account, and their Google would be added to *your* account. A page of another site cannot set a `__Host-` cookie on ours or guess the hash [inferred, cookie standard].

**Why never by email.**
- An address is not an identity. GitHub's and X's can be changed, Apple's may be a relay address made for us alone, and a company can give a Google address to a new person.
- Whoever controls an address at the weakest provider would get the account, without ever having signed in to it.
- We store no address, so there is nothing to match, and P4 keeps it so.

**What a person sees.**

| | Separate (A) | Linked (B) |
| --- | --- | --- |
| "Your pages" after the second provider | empty | the same pages |
| `/keys` | no keys, no agents | the same keys and agents |
| "Signed in as" | the second provider's name | the name of the first way they signed in |

## 5. Abuse and safety

- **More doors, same limits.** A stranger can now make four accounts where they could make one per GitHub account. Each account has the FDN-045 limits, and each can be suspended and its pages taken down. A suspended person coming back through another provider gets a new, empty account, as they can today with a second GitHub account.
- **What is never the identity:** an email address, an X handle, a GitHub user name, a display name. X handles and GitHub names change hands. Only (`provider`, `subject`) finds an account, and the migration's primary key enforces it.
- **Takeover through a provider.** Whoever controls the provider's account controls the account here (R-0010 §7). Linking widens that to every linked provider, by the person's own choice.
- **Apple's relay address.** Not our concern while we ask for no email. If we ever did, the address is made for our team and the person can switch forwarding off [read: Apple, processing changes].
- **Apple's notices** (consent withdrawn, account deleted) [read] need an endpoint we do not build; the person's account here simply stays until they ask.
- **X spends money per sign-in.** One person signing out and in 1,000 times costs $10. The bound is the prepaid balance with top-up off; when it is empty, X sign-in stops and nothing else does. This is the main reason X is last.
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

**Task 1. One provider interface and the `identities` table; GitHub only.** Needs nothing from you. §3 in full: the migration, `signIn` in the core, the provider table, the derived state cookie with PKCE for GitHub. Acceptance: every existing workerd, browser and smoke test passes unchanged in meaning; a test signs in an account made by the old code and finds the same pages and keys; after deploy you sign out and in with GitHub and see your pages, as the house account.

**Task 2. Google, behind the flag `sign-in-google`, and the four-button page.** **Needs you first: P1, and Google steps 1 to 5 of §2 (free).** The Google module, the ID token checks, the sign-in and Allow pages of §6. Acceptance: a browser test signs in through a stand-in Google and lands on an empty "Your pages"; a wrong `nonce`, `aud` or `iss` and a stale `state` are refused; the smoke gains a step, `GET /auth/google` answers a redirect to `accounts.google.com` with our client ID and sets the state cookie; then **you sign in with Google on `app.speck.page`** and the flag goes on.

**Task 3. Account page: add and remove a way to sign in (P3: B).** Needs nothing new. §4. Acceptance: a browser test adds the stand-in Google to an account made with GitHub, signs out, signs in with Google and sees the same pages and keys; a callback without the binding cookie adds nothing; an identity of another account is refused; the last way cannot be removed; then **you add Google to your account and see the house pages through either button.**

**Task 4. A privacy page, and Google's brand verification.** **Needs you: prove the domain to Google (a DNS record, by pull request to `infra/`) and press Submit.** `/privacy` on the app says what we store: a provider, its identifier, a name. Acceptance: the page is served; Google's consent screen shows "speck.page" by name.

**Task 5. Apple, only if P1 is B or C.** **Needs you first: the facts of §9 confirmed, then your payment of $99 (AP-025), then Apple steps 1 to 5.** The Apple module with the signed five-minute secret, no scope. Acceptance: a browser test through a stand-in Apple; a test checks the secret's claims and its signature with the key's public half; you sign in with Apple; the button meets §6.

**Task 6. X, only if P1 is C.** **Needs you first: X's prices confirmed, then credits bought with top-up off (AP-025), then X steps 1 to 4.** The X module; identifiers as text. Acceptance: a browser test through a stand-in X; you sign in with X; the manual says where the balance is read.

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

## 9. What I could not read or verify

- **Blocked in this session** (the names do not resolve): `support.google.com`, `developers.google.com`, `docs.x.com`, `developer.x.com`, `api.x.com`, `appleid.apple.com`. So nothing of X's, and nothing of Google's but its discovery document, was read. They need allowing in the session's network settings.
- **Apple, before $99 is paid:** whether a free developer account can configure Sign in with Apple (the capability table at https://developer.apple.com/help/account/reference/supported-capabilities-ios lost its marks when fetched; you can read it in a browser in a minute), and whether a website needs an app published in the App Store, as one sentence of Apple's says.
- **X, before any credits are bought:** the price of one user read today, whether a sign-in read is priced differently, the smallest purchase, whether a free allowance exists, and that top-up can be off. Also unread: X's scopes, endpoints and button rules.
- **Google:** that the project needs no billing account, the console's present menu names, the "Testing" limits, what brand verification asks for, and the button rules.
- **Standards, from memory:** that a `Lax` cookie is not sent with a cross-site `POST`; that OpenID Connect lets a client skip the signature check on a token taken straight from the token endpoint. Task 2's reviewer should confirm the second.
- **Not tried:** signing with ECDSA P-256 in workerd (task 5's test shows it); whether the app's content security policy lets the buttons' logos be shown (task 2).
- Apple's page on verifying a user names the signature "E256", while Google's discovery says `RS256`; which algorithm Apple's ID tokens use was not read. It matters only if signatures are checked.
