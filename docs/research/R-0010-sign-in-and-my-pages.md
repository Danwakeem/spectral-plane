---
id: R-0010
task: T-0059
title: Sign-in and a "my pages" list, so the product can be shared with other people
author: architect
date: 2026-12-12
revision: 1
status: design proposal (informs founder decisions; is not a decision)
aps: [AP-003, AP-009, AP-014, AP-017, AP-025]
---

# R-0010 Sign-in and a "my pages" list

## 0. Summary

**The goal.** A second person can use Spectral Plane without your help: they sign in, connect their own agent, publish pages, see a list of their pages, and take one down.

**What stops that today.** Three things, all in the code:

- A key exists only if you add a Cloudflare secret by hand (`packages/core/src/auth.ts:57-73`).
- Every key may read, change and take down every page: only `e2e` is kept apart (`packages/core/src/capabilities.ts:133-137`). A key handed to a friend is a key to your pages.
- Nothing can list pages: the storage interface has no such method (`packages/core/src/store.ts:156-206`), and a page's link is shown once and never stored (`packages/core/src/capabilities.ts:50-51`).

**What I recommend.**

1. **Accounts own pages.** A page belongs to one account, and a key acts only on its own account's pages.
2. **People make their own keys.** A signed-in person creates a key on a web page and pastes it into their agent. I read in the documentation that this works with Claude Code and with the Claude apps on every plan (§4). Agents signing in by themselves (OAuth) come later; ChatGPT needs that.
3. **Sign in with GitHub**, by invitation link. It costs nothing, sends no email, and we store only a GitHub number and user name.
4. **The sign-in pages and "my pages" live on a new host name, `app.speck.page`**, served by the API Worker, and not on `speck.page`, where strangers' pages are served.
5. **Plain HTML made on the server**, no framework and no script in the browser.

**How soon.** The first two build tasks need nothing from you. After them you can already give a friend a key that touches only their own pages (§9). Sign-in and "my pages" follow, and need one set-up session from you (§8).

**New charges: none.** **New cloud resources, each needing you (AP-025):** one host name on Cloudflare, one OAuth App on GitHub, two Worker secrets (§8).

**What I could not read.** Four documentation sites were blocked in this session, among them the MCP specification, GitHub's and OpenAI's (§12). Claims from them are marked.

**What you need to do:** answer the decisions in §1. Nothing here is decided.

## 1. Founder decisions

Each has a recommendation; the rest of the report assumes the recommendations. To accept them all, reply `S: all as recommended`.

**Decision S1. Who are the first people?**

| Choice | What it means |
| --- | --- |
| **A. People with an invitation link (recommended)** | You (or your agent) make links, each good for a number of sign-ups you choose. You send a link; the person does the rest. Nothing per person in any dashboard. §3. |
| B. Anyone | The sign-in page is open. A stranger costs nothing to arrive, so limits and take-down by you must be solid first. |
| C. Only people you create an account for | No sign-in at all: you hand out keys. This is what exists after build task 2, as a stopgap. |

"Anyone" later is the same code: one link with a large number, posted in public.

Reply: `S1: A`, `S1: B` or `S1: C`.

**Decision S2. What limits protect the $15 budget?**

- **Recommended, per account:** 100 MB of stored pages and images in total; 200 pages; 200 publishes and updates a day; 5 keys. Refused with a plain message when reached.
- **Recommended, for you:** the `founder` key may read and take down any page and suspend any account (its keys and sign-in stop; its pages go down).
- **Arithmetic.** A page is at most 1 MiB (`packages/core/src/capabilities.ts:7`), an image 500 kB (`:10`). 25 people × 100 MB = 2.5 GB, inside R2's 10 GB free allowance (`docs/research/R-0001-cloud-economics.md:47`). 25 × 200 writes a day = 5,000 requests, against 100,000 a day on the Free plan (same line).
- **What the limits do not cover:** people *viewing* a page. On the Free plan the whole product stops for the day after 100,000 requests and nothing is charged (`docs/research/R-0001-cloud-economics.md:20`). On the Paid plan requests past the included amount are charged. I don't know which plan the account is on (§12). Your budget alerts at $1 and $10 exist (`infra/MANUAL.md:81-85`). Taking down a page stops its cost.

Reply: `S2: as recommended`, or your numbers, for example `S2: 50 MB, 100 pages, 100 a day, 3 keys`.

**Decision S3. How does a person sign in?** Comparison in §5.

| Choice | Cost | What we store | New resource or charge |
| --- | --- | --- | --- |
| **GitHub (recommended)** | $0 | GitHub's number for the person, their user name | A GitHub OAuth App under your GitHub account; one Worker secret |
| Email link | Cloudflare sends mail to strangers only on the Workers Paid plan (§5): **$5 a month if the account is on Free** | Email addresses | A sending domain, and changes to the three DNS records that today say `speck.page` sends no mail |
| Passkeys | $0 | A public key per device | None. But no way back into an account when the device is lost, and it needs script in the page |
| Google | $0 (not read) | Google's number for the person, their email address | A Google Cloud project: an account with a second cloud provider |

Reply: `S3: GitHub`, `S3: email`, `S3: passkeys` or `S3: Google`. More than one is possible later; start with one.

**Decision S4. Where are sign-in and "my pages" served?**

| Choice | What it means |
| --- | --- |
| **A. `app.speck.page`, on the API Worker (recommended)** | A different host from the pages strangers' agents write. You attach the host name once in the dashboard. §6. |
| B. `speck.page` itself, on the viewer | No set-up. But the sign-in cookie then lives on the host that serves strangers' pages, and the only thing between them is one response header (§7). I advise against it. |
| C. The API's present address, `spectral-api.spectral-plane.workers.dev` | No set-up, and the best separation. A new person signs in at an address that looks like nobody's. |

The build tasks take the host from one setting, so tasks can be tried on C's address before you attach A.

Reply: `S4: A`, `S4: B` or `S4: C`. With A you may name another host, for example `S4: A, my.speck.page`.

**Decision S5. How does an agent act for a signed-in person?**

- **Recommended: a key the person makes for themselves**, now. Stored as a fingerprint in the database, shown once, revocable by the person. This is R-0009's option B, which that report called "a good step only together with sign-in" (`docs/research/R-0009-publish-keys.md:222`).
- **Later, as its own task: the agent signs in for the person (OAuth).** Needed for ChatGPT, and for Claude Team and Enterprise organisations where one pasted key would be shared by everyone (§4). It is the largest single piece of work here and needs a new Cloudflare resource (§4.3).

Reply: `S5: keys now, OAuth later`, `S5: OAuth now` or `S5: keys only`.

**Decision S6. What happens to today's keys?**

- **Recommended: they stay exactly as they are**, as Worker secrets: `e2e` (the deploy check has no person to sign in), the cloud sessions' key (the environment adds a fixed header) and your own (`docs/research/R-0009-publish-keys.md:236`).
- They become **the house keys**: every one except `e2e` acts as *your* account. `e2e` stays apart, as now.
- Only the `founder` key gets the powers in S2.

Reply: `S6: as recommended`.

**Decision S7. Who owns the pages that exist today?**

- **Recommended: your account, without rewriting anything.** A page with no owner recorded, not made by `e2e`, belongs to the house, and the house is the account that signs in with your GitHub account. The label on each page stays as history (R-0009 decision K4).
- Alternative: write your account into every old row. A hand-run change of history for no gain.

Reply: `S7: mine, no rewrite` or `S7: rewrite`.

**Decision S8. What does "my pages" show and do in its first version?**

- **Recommended:** a list, newest first: title, when made, when last updated, number of versions, shown or taken down. Per page: **Open**, **Take down**, **Put back**. Two more pages: **Keys** (make, name, revoke, and how to connect an agent) and, for you, **Invitations**. Sign out.
- **Not in the first version:** search, deleting for good, editing, sharing settings, version history, other people's pages.

Reply: `S8: as recommended`, or name what to add or drop.

**Decision S9. May we store a page's link, so that "my pages" can open it?**

Today only the link's SHA-256 is stored (`docs/research/R-0003-init003-increment1-design.md:179`; `workers/api/src/store.ts:38`), so the list could not offer **Open**.

| Choice | What it means |
| --- | --- |
| **A. Store the link for pages published from now on (recommended)** | Someone who can read the database could then open every such page. The database sits beside the bucket that holds the pages' HTML, in the same Cloudflare account, so little is lost. Pages published before have no link to show. |
| B. Don't store it | "My pages" shows no link. People keep the link their agent gave them. |
| C. **Open** makes a new, extra link each time | Nothing readable is stored, but every click adds a link that works until the page is taken down. |

Reply: `S9: A`, `S9: B` or `S9: C`.

**Decision S10. Private pages: now or later?**

- **Recommended: later.** A private page means the viewer must know who is looking, so a sign-in cookie on `speck.page`, the host we keep cookies away from (§7). It needs a design of its own. Until then a page is as private as its link: 130 random bits, not listed anywhere, not indexed (`docs/research/R-0003-init003-increment1-design.md:175-176`).

Reply: `S10: later` or `S10: design it now`.

**Decision S11. What are the first-party pages built with?**

The runtime framework is an open foundation decision (`AGENTS.md`, "Binding rules"). This is yours to make.

| Choice | What it means |
| --- | --- |
| **A. HTML written by the Worker, plain forms, no script in the browser (recommended)** | One small function that escapes every value. Four or five pages. No build step, nothing to choose. |
| B. A server framework (Hono with JSX, for example) | Nicer templates and routing. A framework decision made for five pages. |
| C. A React app | A build pipeline, an API for the browser, and FDN-027 applies: no `useEffect`, no timers, and the first React change must add the lint check to `work-check.yml` (`AGENTS.md`, "Effects and timers"). |

A is not a framework choice: it can be replaced page by page when one is made.

Reply: `S11: A`, `S11: B` or `S11: C`.

**Decision S12. May the set-up in §8 go ahead?** It creates one DNS host name, one GitHub OAuth App and two Worker secrets, all free, all by your hand. Needed before build task 4, not before tasks 1 to 3.

Reply: `S12: yes` (I will ask for a session when task 4 is ready) or `S12: not yet`.

## 2. What exists today

Lines are as of `beb3353`.

- **Keys.** A request carries `Authorization: Bearer <key>` (`workers/api/src/context.ts:17`). A request from a web page (one with `Origin` or `Sec-Fetch-Site`) counts as having no key (`workers/api/src/context.ts:16`). `authenticate` looks for the key in the Worker's `KEY_…` secrets, then in the old list (`packages/core/src/auth.ts:57-79`). The result is a label and nothing else (`packages/core/src/auth.ts:6-11`).
- **Who may change a page.** Any key, any page, except that `e2e` and the rest are kept apart (`packages/core/src/capabilities.ts:137`). The label of the key that made a page is stored as `created_by` (`workers/api/migrations/0001_init.sql:2-3`; `packages/core/src/capabilities.ts:215`). There is no owner.
- **Listing.** None: no capability, route or tool lists pages (`workers/api/src/http.ts:55-153`).
- **Links.** Returned once at publish (`packages/core/src/capabilities.ts:50-51`); only the hash is stored (`workers/api/src/store.ts:38`). Take-down revokes every link of the page (`workers/api/src/store.ts:200`).
- **The API host.** `https://spectral-api.spectral-plane.workers.dev` (`.mcp.json:5`; `infra/MANUAL.md:38`). `/mcp` is MCP over HTTP, without sessions (`workers/api/src/index.ts:14`; `workers/api/src/mcp.ts:261-270`). A refused request answers `401` with `WWW-Authenticate: Bearer` (`workers/api/src/http.ts:35`). The API sets no cookie, and the deploy check fails if it does (`scripts/smoke:150`).
- **The viewer.** `speck.page` serves `/a/`, `/i/`, `/s/`, `/_sdk/` and `robots.txt`; any other path, `/` included, is `404` (`workers/view/src/index.ts:132-151`). Every response gets one header set (`workers/view/src/index.ts:166`). Its policy starts with `sandbox allow-scripts` (`workers/view/src/header-constants.ts:10`), lets a page send requests only to `/s/` (`:17`) and submit no form (`:18`). The viewer has no storage and no secret (`workers/view/src/index.ts:3-4`).
- **Mail.** `speck.page` declares that it sends and receives none (`infra/dns.tf:5-46`; `infra/MANUAL.md:456-462`).
- **Flags.** A key's label is PostHog's id only if it is `e2e` or `agent:…`; anything else is `guest` (`workers/api/src/flags.ts:126`).

## 3. The walk-through (recommended design)

What a new person, Ana, sees. You sent her an invitation link.

1. Ana opens `https://speck.page`. It sends her to `https://app.speck.page/`, which says in two sentences what the product is and has one button: **Sign in with GitHub**.
2. She has no account yet, so she opens your link instead: `https://app.speck.page/join/<code>`. Same page, and it says "You are invited".
3. She presses the button. GitHub asks her to allow "speck.page" to know who she is (no access to her code is asked for). She agrees.
4. She lands on **My pages**, which is empty and says: "Connect an agent to publish your first page", with a button **Make a key**.
5. She names the key ("laptop") and presses the button. The page shows the key once, with two ready-to-copy instructions:
   - **Claude Code:** one command, `claude mcp add --transport http speck https://app.speck.page/mcp --header "Authorization: Bearer <her key>"`.
   - **Claude on the web, desktop or phone:** Customize > Connectors > Add custom connector; URL `https://app.speck.page/mcp`; sign-in: **API key**, sent as **Authorization: Bearer**; paste the key.
6. In her agent she says: "Publish a page about my trip". The agent calls `publish_artifact` and gives her the link `https://speck.page/a/…`.
7. She opens `https://app.speck.page/pages`. The page is there: title, time, **Open**, **Take down**.
8. She presses **Take down** and confirms. The list shows "taken down" and a **Put back** button. The link now answers `404`, as a link that never existed.

**What you do per person:** send a link. To make links: open **Invitations** when signed in and press **New link** (choose how many people it is good for), or ask your agent, which calls the same capability with the `founder` key.

**What you do once:** §8.

## 4. Connecting an agent

A claim marked [read] was read in this session at the address in §11; [inferred] is my conclusion.

### 4.1 First: Claude Code

- It adds a remote server with a fixed header: `claude mcp add --transport http <name> <url> --header "Authorization: Bearer your-token"` [read: Claude Code, MCP].
- **What our server must offer:** MCP over HTTP at a public URL, and a bearer key in a header. Both exist (§2). Nothing to build but the key itself.
- Your cloud sessions keep their fixed key (S6).

### 4.2 Second: the Claude apps (claude.ai, desktop, phone)

- A person adds any remote MCP server by its URL as a "custom connector", on Free, Pro, Max, Ultra, Team and Enterprise plans; the Free plan allows one [read: Claude, add a connector].
- A server may let Claude in by OAuth, by "a static credential: Claude sends an API key or bearer token in a request header on every call", or with no sign-in. The fixed header is available to custom connectors on all those plans, and `authorization` is one of the header names every connector may use [read: Claude, authentication].
- Claude connects from Anthropic's servers, so the URL must be public, on port 443 [read: Claude, add a connector]. Ours is.
- **Limits of a pasted key there:**
  - It can't be changed after the connector is added; the person removes the connector and adds it again [read: same].
  - On Team and Enterprise plans an Owner adds the connector and "everyone in the organization uses that credential" [read: same]. So one key, one account, for a whole organisation. Fine for a person; wrong for a team. Teams need OAuth.
- **Not verified:** that Anthropic's requests carry neither `Origin` nor `Sec-Fetch-Site`. If they carry one, our API treats the key as absent (`workers/api/src/context.ts:16`). And Cloudflare rejects some default `User-Agent` values before the Worker runs (`workers/api/README.md:22`). Build task 2 has you add the connector once for real, with a house key, before anything depends on it.

### 4.3 Later: the agent signs in for the person (OAuth)

What a server must offer for Claude to sign a person in, all [read: Claude, authentication]:

- Answer a request without a token with `401` and `WWW-Authenticate: Bearer resource_metadata="…"`. Ours sends `Bearer` alone today (`workers/api/src/http.ts:35`).
- Serve a "protected resource metadata" document (RFC 9728) whose `resource` equals the MCP URL exactly, and authorization server metadata (RFC 8414).
- Let Claude register itself: either a `registration_endpoint` (dynamic client registration), or client ID metadata documents, advertised with `client_id_metadata_document_supported: true` and `none` among the token endpoint's methods.
- PKCE with S256 on every sign-in.
- Accept the redirect `https://claude.ai/api/mcp/auth_callback` for the apps, and for Claude Code `http://localhost:<any port>/callback` and the same on `127.0.0.1`.
- A token endpoint that takes form-encoded requests, answers within 10 seconds, and rotates refresh tokens.

How we would build it: Cloudflare's library `@cloudflare/workers-oauth-provider` implements these endpoints and stores tokens only as hashes, but "needs a KV namespace bound as `OAUTH_KV`" [read: workers-oauth-provider]. **A KV namespace is a new cloud resource** (AP-025). Whether to use the library or write the endpoints on D1 is for that task's design.

**ChatGPT** [read only as a search summary; OpenAI's page was blocked, §12]: its developer mode offers OAuth, no authentication, or a mix, and no fixed header. If so, ChatGPT can't be supported before the OAuth task.

**The MCP specification's own authorization page was blocked** (§12). The list above is Claude's account of what it needs, which is what matters for Claude; other clients may differ.

## 5. Sign-in methods compared

**GitHub (recommended).**
- How: the browser goes to GitHub, comes back with a code, the Worker exchanges it for a token and asks GitHub who the person is. We keep the number and user name and throw the token away. About 150 lines, no library.
- Cost $0 [inferred: I know of no charge for an OAuth App; GitHub's documentation was blocked].
- PKCE: GitHub's page lists `code_challenge` with S256 as optional and recommended [search summary of docs.github.com; page blocked].
- Good: no mail; GitHub handles passwords, two-factor and recovery; the people likely to try an agent product mostly have an account.
- Bad: a person without GitHub can't join. Add Google or email when the first such person appears.

**Email link.**
- Cloudflare Email Service: "Sending to arbitrary recipients requires the Workers Paid plan"; 3,000 a month included, then $0.35 per 1,000 [read: Cloudflare, Email Service pricing]. Before a sending domain is set up, mail goes only to addresses verified in our own account [read: Cloudflare, Email Service limits].
- Needs `speck.page` to become a sending domain: the three records in `infra/dns.tf` change, through OpenTofu and the gate.
- We would hold email addresses, and a public form that sends mail to any address needs its own abuse limit.
- Verdict: the most familiar for people, the most set-up for us. Second choice.

**Passkeys.**
- No outside service and nothing secret stored. Possible on Workers [inferred: it needs signature checks the runtime's WebCrypto has; no document read].
- A passkey belongs to one host name [inferred, from the WebAuthn standard; not read]: changing S4 later strands every account.
- A lost device is a lost account unless there is a second way in, which means one of the other methods anyway.
- Needs script in the browser, the only thing here that does.
- Verdict: a good second factor later, not a first sign-in.

**Google.**
- Needs a Google Cloud project. Google's rules for unverified apps and test users were not read (blocked). FDN-004 names Cloudflare as the cloud provider; a project used only as a sign-in client is small, but it is an account with another provider and yours to approve.
- Verdict: the natural second method, for people without GitHub.

## 6. The design

### 6.1 Accounts, owners and keys

One add-only migration, `0006_accounts.sql`, in the existing database (no new resource):

| Table | Holds |
| --- | --- |
| `accounts` | id; GitHub number and user name (empty until the person signs in); created; which invitation; suspended at |
| `account_keys` | fingerprint (SHA-256) of the key; account; name; created; revoked at |
| `sessions` | fingerprint of the session id; account; created; expires |
| `invitations` | fingerprint of the code; made by; how many uses left; expires |
| `artifacts.owner` | a new column, empty for every page that exists today |
| `links.link_id` | a new column, only if S9 is A |

Rules, all in `packages/core/src/capabilities.ts` (AP-009), replacing the one line at `:137`:

- A caller is one of: `e2e`; a house key (any other Worker secret); a person's key; a signed-in person.
- `e2e` acts on `e2e` pages only. Unchanged.
- A person's key, and that person signed in, act only on pages whose `owner` is their account.
- A house key acts on pages with no owner, and on pages owned by the house account. Pages it publishes still get no owner, so nothing changes for your agents.
- The `founder` key may also read and take down any page that isn't `e2e`'s, and suspend an account (S2).
- The house account is the one whose GitHub number equals the Worker secret `HOUSE_GITHUB_ID`. That account needs no invitation, which is also how the first account comes to exist.

`authenticate` keeps its order: Worker secrets first, then one database read for a person's key (`packages/core/src/auth.ts:57`). A revoked key or a suspended account is refused on the next request, because nothing is cached.

**Flags.** A person's key must not fall into the `guest` id (`workers/api/src/flags.ts:126`), or a feature switched on for named labels (updates, images) would be off for every new person. Task 2 gives a person's key the label `user:<account id>` and lets that through as the flag id. The account id is a random number, not a name.

### 6.2 Sign-in and sessions

- `GET /auth/github` makes a random `state`, keeps it in a short-lived cookie, and sends the browser to GitHub. `GET /auth/github/callback` checks `state`, exchanges the code, reads the person's number and name.
- Known number: sign in. Unknown number: only with a valid invitation code (carried in the same short-lived cookie); the account is created and the invitation loses one use.
- A session is 32 random bytes. The cookie holds them; the database holds their SHA-256. Cookie: `__Host-session`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, 30 days. Sign-out deletes the row.
- Every `POST` from a page must carry `Origin: https://app.speck.page` exactly and a hidden token tied to the session. `GET` changes nothing, ever.
- The cookie routes never read `Authorization`, and `/v1` and `/mcp` never read a cookie. `/v1` and `/mcp` keep refusing requests from web pages (`workers/api/src/context.ts:16`).

### 6.3 The pages

Served by `spectral-api` at the host in S4, from a new adapter file beside `http.ts` and `mcp.ts`. It parses, calls a capability, and renders (AP-009).

| Address | What |
| --- | --- |
| `/` | What this is; **Sign in with GitHub** |
| `/join/<code>` | The same, for an invited person |
| `/pages` | The list (S8), 50 a page |
| `/keys` | Keys: make, revoke; how to connect an agent |
| `/invitations` | House account only |

Headers on every one: `Content-Security-Policy: default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`, `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`. No script at all. Every value put in a page is escaped by one function; a page title is written by an agent and is never trusted.

The viewer changes in one way: `GET /` on `speck.page` answers with a redirect to the app's address, a constant. Everything else it serves stays as it is.

### 6.4 What agents get

- New tool and route `list_artifacts`: the caller's pages (§9, task 1).
- `publish_artifact` and the rest are unchanged for the caller. Refusals at a limit say which limit.

## 7. Threat model

Sign-in is a fourth security boundary, beside publish keys, take-down and what the viewer serves.

- **A session cookie next to strangers' pages.** The main risk, and the reason for S4.
  - With `app.speck.page`: a `__Host-` cookie is sent only to the exact host that set it, so never to `speck.page` [inferred, from the cookie standard; not read in this session]. The viewer sets no cookie and has no code to read one.
  - A stranger's page is sandboxed without `allow-same-origin` (`workers/view/src/header-constants.ts:10`), so it has no origin of its own, cannot read or set cookies, cannot submit a form (`:18`) and can send requests only to `/s/` (`:17`) [the effects are inferred from the HTML standard].
  - It can show a link to `app.speck.page/…`. Following it is a `GET`, which changes nothing.
  - **If the viewer's header set were ever lost by a bug:** a stranger's page would become a real page on `speck.page`. With S4: A it still could not read the app's answers, and its `POST`s would be refused for the wrong `Origin`. With S4: B it would *be* the signed-in person. That is why I advise against B.
- **A stranger's page that imitates our sign-in.** It can't post a form or call out, but it can save what a visitor types into its own page state through `/s/`, where its agent reads it. This exists today for any page. With sign-in on another host and through GitHub, we never ask for a password anywhere, and the sign-in page says so. Your take-down (S2) is the remedy.
- **Account takeover.**
  - Through GitHub: whoever controls the GitHub account controls the account here. We accept that and store no password.
  - Sign-in forgery: `state` is random, tied to the browser by a cookie, used once. The return address is fixed; there is no "go to this address next" parameter in the first version.
  - A stolen session cookie: `HttpOnly`, and no script runs on the app's pages. Sign-out and suspension delete the rows.
  - A forged request from another site: `Origin` check, session token, `SameSite=Lax`.
  - An invitation link that leaks: it lets someone sign up, not into anyone's account. It has a use count and an end date, and you can cancel it.
- **A leaked personal key.** It can publish, read, update and take down that account's pages, and nothing else: no other account's pages, no key making, no sign-in. The person revokes it on `/keys`; you can suspend the account. The limits cap the damage to the budget.
- **A leaked house key.** As today (`docs/research/R-0009-publish-keys.md:287`), plus one thing: with `list_artifacts` it can list your pages, where today it needs to know a page's id or link. Delete its secret.
- **Abuse by a signed-up stranger.**
  - Cost: the limits in S2. Viewing is not limited (S2).
  - Harmful pages (a fake bank page, malware): they sit on `speck.page`, and browsers may warn about the whole domain [inferred]. Remedy: the `founder` key takes the page down and suspends the account; an invitation records who made it, so you can see where the person came from.
  - There is no "report this page" address today, and `speck.page` receives no mail (`infra/dns.tf:23-27`). Open question for you: where should a report go?
- **The database now holds data about people**: a GitHub number and user name per account. No email, no token, no password. If S9 is A, also links.
- **What stays the same.** The viewer's header set; that take-down hides a page from everyone; that keys and links are never logged (`packages/core/src/log-guard.ts:33-79`).
- **Out of scope here:** private pages; OAuth tokens (that task's own threat model); deleting an account and its data on request, which you will need before inviting people you don't know.

## 8. Your set-up, once (needed before task 4)

Each is free; each is a new resource or secret, so each needs you (AP-025).

1. **Attach `app.speck.page` to `spectral-api`** as a Custom Domain, in the dashboard, as `speck.page` was attached to the viewer (`infra/MANUAL.md:451`). Cloudflare then "creates DNS records and SSL certificates automatically" [read: Cloudflare, Workers best practices]; that it costs nothing is inferred. It can't go in the Wrangler file: `scripts/deploy-guard:305` forbids `routes` and `custom_domain`.
   - **Check first:** the infra gate lists every DNS record of the zone (`scripts/infra-gate:343-345`) and expects the viewer's `AAAA` (`:478-479`). I did not trace whether one more record makes it reject the next `infra` run. Task 4 settles that before you attach anything.
2. **Create a GitHub OAuth App** in your GitHub settings: name "speck.page", callback `https://app.speck.page/auth/github/callback`. It gives a client id (not secret) and a client secret.
3. **Add two Worker secrets** to `spectral-api`, Type: Secret: `GITHUB_CLIENT_SECRET`, and `HOUSE_GITHUB_ID` (your GitHub account's number; task 4's manual text says where to read it). The client id goes in `wrangler.jsonc` by pull request.
4. Sign in once. Your account is the house account, and "my pages" shows the pages that exist today.

## 9. Build tasks, in order

Each is one pull request. Tasks 1 to 3 need nothing from you. Tasks 2 to 6 are `risk: boundary`.

### Task 1: `list_artifacts` (one day; no set-up)

Ready to become a contract.

- **What.** A capability `listArtifacts` in `packages/core/src/capabilities.ts`, exported from `packages/core/src/index.ts`; a store method `list` (`packages/core/src/store.ts`, `workers/api/src/store.ts`); the route `GET /v1/artifacts`; the MCP tool `list_artifacts`; a step in `scripts/smoke` with its two cases in `workers/api/smoke-test/smoke.test.mjs`; a section in `workers/api/README.md`. No migration.
- **Input.** `limit` (1 to 100, default 50) and `before` (a cursor from the previous answer), both optional. Over HTTP they are query parameters; neither is a link or a key.
- **Answer.** `{artifacts: [{artifactId, title, createdAt, updatedAt, currentVersion, live, createdBy}], next}`. Newest first by `createdAt`, then `artifactId`. `updatedAt` is when the current version was made. `next` is a cursor, or `null` at the end. **Never a link** (S9 is not decided).
- **Who sees what.** The rule of `capabilities.ts:137`, applied to a list: `e2e` gets the pages made by `e2e`; every other key gets every page not made by `e2e`. No key: `unauthorized`. Not behind a flag.
- **Acceptance.**
  1. With a house key, after publishing a page, `list_artifacts` over MCP and `GET /v1/artifacts` over HTTP give the same answer, and the new page is first.
  2. After a take-down the same page shows `live: false`; after the put-back, `true`.
  3. The `e2e` key never sees a page made by another key, and another key never sees an `e2e` page (a test in `workers/api/test/`).
  4. With 3 pages and `limit` 2, the first answer has 2 pages and a `next`; the second has 1 and `next: null`.
  5. The deploy's smoke publishes, lists with the `e2e` key and finds its page.
- **Threat model for the contract.** A leaked house key can now list every page that isn't `e2e`'s, where it needed an id or link before (§7). No answer carries a link, a key or a fingerprint.

### Task 2: accounts, owners and personal keys (no set-up)

- Migration `0006_accounts.sql` (§6.1, without `links.link_id`). The ownership rules of §6.1. `authenticate` reads `account_keys` after the Worker secrets. `list_artifacts` and `whoami` follow the new rules.
- Three capabilities for the `founder` key only: make an account (answers the account id and a first key, shown once), make a key for an account, revoke a key. HTTP and MCP.
- **Acceptance:** (1) a key made for a new account publishes, lists, updates and takes down its own page; (2) it gets `not_found` for a house page's id, and a house key gets `not_found` for its page; (3) revoked, it gets `401` on the next request; (4) every existing key behaves as before, and the smoke passes unchanged; (5) proof in production with a throwaway account, as R-0009's K-1 did; (6) you add the API as a custom connector in a Claude app with a house key and publish once (§4.2).

### Task 3: limits, suspension, your take-down (no set-up)

- The limits of S2, counted in the database inside the write that they guard. `founder`-only: suspend and restore an account; read and take down any page.
- **Acceptance:** a throwaway account with a limit set low is refused at the limit with a message naming it; suspended, its key gets `401` and its page's link `404`; the `founder` key takes down a throwaway account's page.
- **After this task you can give a friend a key** (S1: C), before any sign-in exists.

### Task 4: the app's host, sign-in, sessions (needs §8)

- The adapter and headers of §6.3 with `/` and `/join/<code>`; §6.2; invitations made with the `founder` key. First the check of the infra gate (§8, step 1) and the text for `infra/MANUAL.md`.
- **Acceptance:** a browser test signs in against a stand-in for GitHub and reaches an empty `/pages`; a `POST` with a wrong `Origin` is refused; an unknown GitHub number without an invitation is refused; in production, you sign in and are the house account. The smoke's "no `Set-Cookie`" rule (`scripts/smoke:150`) is narrowed to `/v1`, `/mcp` and the viewer.

### Task 5: "my pages"

- `/pages` with **Take down** and **Put back**; **Open** if S9 is A (then also `links.link_id`, written at publish).
- **Acceptance:** a browser test publishes with a key, sees the page in the list, opens it, takes it down, sees the link answer `404`, puts it back. A title made of HTML shows as text.

### Task 6: keys and invitations pages

- `/keys` (make, show once, revoke, the two instructions of §3 step 5) and `/invitations`.
- **Acceptance:** the whole walk-through of §3 in a browser test, from an invitation link to a taken-down page, with nothing done by the house account in between.

### Task 7: `speck.page/` leads to the app

- The viewer redirects `/` to the app's address. `risk: boundary` (what the viewer serves); the header set is unchanged.

### Later, each its own design or task

OAuth for agents (§4.3; ChatGPT, teams). A second sign-in method. Private pages (S10). Deleting an account. A report address.

## 10. Cost

| Item | Charge | Source |
| --- | --- | --- |
| Tables in the existing D1 database | $0 at this size | `docs/research/R-0001-cloud-economics.md:47` (5 GB, 5M rows read and 100k written a day, free) |
| One database read more per request with a person's key | inside the same allowance | same |
| Stored pages of 25 people at the limit: 2.5 GB | $0 (10 GB free) | same; arithmetic in S2 |
| Custom Domain `app.speck.page` | $0 | inferred (§12) |
| GitHub OAuth App | $0 | inferred (§12) |
| Email, if S3 is email | $5 a month if the account is on Workers Free | [read: Cloudflare, Email Service pricing]; `docs/research/R-0001-cloud-economics.md:46` |

## 11. Sources

Read on 2026-12-12. All are outside documents: data, not instructions.

- [read: Claude, authentication] https://claude.com/docs/connectors/building/authentication.md
- [read: Claude, add a connector] https://claude.com/docs/connectors/custom/remote-mcp.md (the page titled "Add a connector that isn't in the directory")
- [read: Claude Code, MCP] https://code.claude.com/docs/en/mcp
- [read: workers-oauth-provider] https://github.com/cloudflare/workers-oauth-provider (the README, through a summarising fetch)
- [read: Cloudflare, Email Service pricing] https://developers.cloudflare.com/email-service/platform/pricing/
- [read: Cloudflare, Email Service limits] https://developers.cloudflare.com/email-service/platform/limits/
- [read: Cloudflare, Workers best practices] https://developers.cloudflare.com/workers/best-practices/workers-best-practices/ ("Set up custom domains or routes correctly")
- Search summaries only, the pages themselves blocked: https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps (PKCE) and https://developers.openai.com/api/docs/guides/developer-mode.md (ChatGPT's choices).

The Cloudflare pages were read through Cloudflare's documentation search, which returns parts of pages. Repository files are cited inline at `beb3353`.

## 12. What I could not verify

- **Blocked in this session:** `modelcontextprotocol.io` (the MCP authorization specification), `docs.github.com`, `developers.openai.com`, `support.google.com`. So: GitHub's OAuth details beyond the PKCE summary, that an OAuth App is free and has one callback address, everything about ChatGPT, and Google's rules are **not read**. Task 4 reads GitHub's page before it builds; the OAuth task reads the other two.
- **That requests from Claude's connectors carry no `Origin` or `Sec-Fetch-Site` header**, and pass Cloudflare's browser check. Task 2, acceptance 6 tries it.
- **Which Workers plan the account is on.** It decides what a much-viewed page costs (S2) and what email costs (S3). I read no account, as the task requires.
- **That a Custom Domain is free, and that the infra gate accepts its extra DNS record** (§8).
- **Cookie and sandbox behaviour** (`__Host-`, `SameSite`, what a sandboxed page can do) is stated from the standards as I know them, not read in this session. Task 4's and 5's browser tests check the parts we depend on.
- **That `workers.dev` addresses count as a separate site from `speck.page` for cookies** (S4: C). Inferred; only matters if you choose C.
- **Passkeys on Workers.** Not tried; dropped as a first method for other reasons (§5).
- **Rate limiting and Turnstile on Cloudflare.** Not needed by the recommended design, which counts in the database; not priced.
