---
id: R-0031
task: T-0274
title: Setting up a customer's DNS for them, and the whole app at a customer's domain
author: researcher
date: 2026-12-24
revision: 2
status: evidence and options (nothing here is a decision; candidates are marked)
aps: [AP-012, AP-025]
---

# R-0031 Setting up a customer's DNS for them, and the whole app at a customer's domain

Asked by the founder on 2026-12-24 (contract T-0274). Revision 2 answers the review of revision 1 (the main risk of C, a corrected quotation, and the reviewer's suggestions). Marks: **[decided]** the founder said it; **[verified Sn]** read on 2026-12-24 in source Sn (table at the end); **[code: file]** seen in this repository; **[not verified]** no source I read settles it; **[candidate]** an option, not a decision. Public documentation only: no sign-up, no call to any provider's API, no charge, nothing created.

## Decisions

- **[decided]** (the founder, 2026-12-24, as quoted in the contract; no FDN number is known to this note): serving the whole app at a customer's domain ("C") should stay possible; the app and the published pages stay on separate hosts; a customer should not have to set up two DNS records by hand.

Everything else below is evidence or a candidate.

## 0. In short

1. **One-click set-up exists as an open protocol, Domain Connect, and it is free to publish for.** We publish one small template; the customer is sent to their DNS host, signs in there, presses approve, and the host adds the records. We never hold a customer's password or token [verified S1, S2, S4].
2. **It covers only some DNS hosts:** Cloudflare, GoDaddy, IONOS, Vercel, WordPress.com, NameSilo, Plesk and four small ones [verified S3]. Namecheap, Squarespace, Route 53, Netlify, Porkbun and name.com are not on the list. Cloudflare, GoDaddy and IONOS's parent group together host DNS for about a third of the websites W3Techs surveys [verified S20].
3. **Each DNS host is asked separately, by email.** Cloudflare and Vercel document it and name no fee [verified S4, S5]. **GoDaddy's terms are not public**; a 2024 lawsuit alleged it put requests on hold and asks for a fee [verified S15: one party's allegation]. Ask before building for GoDaddy.
4. **One template can add two records in one click** [verified S1, S5].
5. **Using providers' own APIs instead means holding customers' DNS credentials** (a GoDaddy token reaches every domain in the account [verified S12]). More code per provider, more to lose. Not recommended at this stage [candidate].
6. **The paid shortcut, Entri, starts at $249 a month** [verified S13]: 16 times the whole budget. No free equivalent was found.
7. **The app at a customer's domain:** two hostnames (`pages.` and `app.`) keeps the separate-hosts rule; so does one hostname for the app with pages left on `speck.page`. **One hostname with app and pages on different paths gives the rule up** (§4).
8. **The main risk of the app at a customer's domain is the domain itself, in every design.** Whoever controls its DNS (the customer, or someone who takes it over) can put their own server behind the app's hostname and receive the sessions of everyone who signs in there. If that session is the person's ordinary one, their whole account and every space they belong to is exposed. **[candidate] limits:** a session there reaches only that domain's space, lives a short time, ends when the domain stops being live, and starts only after the person confirms the domain's name on `app.speck.page` (§4).
9. **Sign-in stays on our host:** GitHub returns only to our registered address; Google would need every customer host registered by hand [verified S16, S17]. People would sign in at `app.speck.page` and be handed over with a one-time code.
10. **Two hostnames cost two of our custom hostnames per customer:** 25 customers under today's cap of 50, 50 under the free 100. Wildcard hostnames and delegated subdomain zones are Enterprise-only at Cloudflare [verified S8, S9].
11. **Smallest next steps [candidate]:** a trial by hand of one wildcard record for two hostnames ($0, no code); detecting the DNS host and showing exact instructions ($0, no secrets); then a Domain Connect template with Cloudflare first ($0, one signing key). The app on a customer's domain is a separate, boundary-risk design task. Details in §6.

## 1. One-click DNS set-up: Domain Connect

### How it works

- **What it is.** An open protocol between a *service provider* (us) and a *DNS provider* (the customer's DNS host). Its specification is version 2.3 (revision 67, 2025-03-02) [verified S1]; it is also an IETF Internet-Draft on the standards track, draft 04 of 2026-10-07, with authors from DENIC, GoDaddy and Cloudflare [verified S2]. It is a draft, not a finished standard.
- **Finding the DNS host.** We read the TXT record `_domainconnect` at the root of the customer's zone; it names a host, and `GET https://<that host>/v2/<domain>/settings` answers `providerId`, `urlSyncUX`, `urlAPI` and, where offered, `urlAsyncUX`. A DNS host that does not have the zone answers 404. No `urlSyncUX` means no synchronous flow [verified S1, S5].
- **The synchronous flow.** We send the browser to `{urlSyncUX}/v2/domainTemplates/providers/{providerId}/services/{serviceId}/apply?domain=…&host=…&<variables>&redirect_uri=…&state=…&sig=…&key=…`. The person signs in at their DNS host, sees the records and approves; the host writes them and sends the browser back to `redirect_uri` [verified S1, S5]. **Cloudflare ignores `state`** (and several other properties) in the apply address [verified S4], so the return has to be recognised another way, such as a value inside the signed `redirect_uri` [candidate]. **We receive no credential.** The DNS zone is the only proof of what was applied, and records may take time to appear, so we check DNS afterwards [verified S2], which our `check` already does [code: `workers/api/README.md`, "Connecting a domain"].
- **Signing.** A template with `syncPubKeyDomain` requires each request to be signed (RSA with SHA-256); the public key is a TXT record under that domain. Unsigned templates that use variables get a phishing warning [verified S1, S2]. Cloudflare and Vercel require the signature [verified S4, S5].
- **The asynchronous flow.** OAuth: the person consents once, we get a token and apply the template later by API. It needs us to be registered as an OAuth client with **each** DNS host (a client secret each) and to keep a refresh token per customer [verified S1]. Cloudflare supports only the synchronous flow [verified S4]. We do not need it: the customer is present when they connect a domain.

### What we would publish

- **A template:** a JSON file named `providerId.serviceId.json` (lower case), with a `records` list. Record types every DNS host must support: A, AAAA, CNAME, MX, TXT, SRV [verified S1].
- **Where.** A pull request to the public repository `github.com/Domain-Connect/Templates`: tested in the project's online editor, passing its linter; requests that pass the automatic check are merged quickly, others wait for a maintainer [verified S6]. No fee is mentioned [verified S6, S7]. The repository holds roughly 4,000 templates [verified S6, a count of the folder listing].
- **Being in the repository is not enough:** "The template is defined by the Service Provider and manually onboarded with the DNS Provider" [verified S1, S2], and "Some DNS Providers may require contractual terms and further template review" [verified S7].
- **Two records in one template: yes.** `records` is a list; each record's `host` is relative to the `host` the template is applied to [verified S1, S2]. Vercel's own example template has a CNAME and a TXT [verified S5]. So one click could add `pages` and `app` under the name the customer chose, or one CNAME plus our own TXT. The target can carry our claim token as a variable (`%token%.domains.speck.page`), which is why the request must be signed.
- **[not verified]** whether the same template can be applied twice in one zone for two different hosts at every DNS host: the draft scopes a template to the `domain` and `host` pair [verified S2], and Cloudflare ignores the `multiInstance` property [verified S4].

### Which DNS hosts support it (as DNS providers)

The project's own list, "Implementation is Live", has eleven names [verified S3]. A name that is absent from it is marked "not listed"; I found no page of that provider that says either way, so absence is **[not verified]** as a "no".

| DNS host | Domain Connect | Flow, onboarding and cost | Source |
| --- | --- | --- | --- |
| Cloudflare | **yes** | Synchronous only; signature required. Steps: merge the template in the public repository, then email `domain-connect@cloudflare.com` with the template link, the names holding the public key, a logo and the **default proxy status** for CNAME records (ours would be DNS only, which R-0027 §1 needs). Template updates are picked up by automation, "no longer than eight hours". No fee or contract is mentioned | [verified S3, S4] |
| GoDaddy | **yes** | Co-author of the protocol; describes both flows (page of 2019). Contact `domainconnect@godaddy.com`. **Terms and cost: [not verified]**; see the note below | [verified S3, S14, S2] |
| IONOS | **yes** | Contact `domain_connect_admin@domain.ionos.com`. IONOS says all its domains carry the `_domainconnect` record by default [verified S19, search summary]. Terms and cost [not verified] | [verified S3] |
| Vercel | **yes** | Synchronous; signature required. Email `domainconnect@vercel.com` with the template link **and a short video of the flow in our product**; also publish in the public repository. No fee mentioned | [verified S3, S5] |
| WordPress.com | **yes** | Contact `registrar@automattic.com`. Nothing else stated | [verified S3] |
| NameSilo, Plesk | **yes** | Contact addresses only | [verified S3] |
| Simply.com, Domain Chief, FENO, Glauca Digital | **yes** | Small hosts; contact addresses only | [verified S3] |
| Squarespace Domains (which took over Google Domains [not verified]) | not listed | No page found saying it supports it | [verified S3 for the absence] |
| Namecheap | not listed | A search found only its own API, nothing on Domain Connect | [verified S3 for the absence] |
| AWS Route 53 | not listed | | [verified S3 for the absence] |
| Netlify DNS | not listed | | [verified S3 for the absence] |
| Porkbun, name.com | not listed | | [verified S3 for the absence] |

- **Corroboration.** Shopify's "connect automatically" works with exactly Cloudflare, GoDaddy and IONOS; every other provider is manual [verified S22]. Vercel, as a service provider, offered one-click set-up for Cloudflare-managed domains first (2025-02-14), "more providers coming soon" [verified S21].
- **GoDaddy.** In a lawsuit filed in 2024, Entri (§3) alleged that a GoDaddy employee wrote in August 2023 that "[a]ll Domain Connect [sic] asks are currently on hold", and that "GoDaddy then asked it to pay a licensing fee to use Domain Connect". The report adds: "according to the lawsuit, GoDaddy is now asking companies that use Domain Connect to make changes on domains registered at GoDaddy to pay a fee." No amount is given [verified S15: a news report of one party's allegations, not a finding, and not a statement that anyone is charged]. The case is reported as dismissed with prejudice by a joint filing of both parties on 2025-02-24, after a settlement [S37, search summary, not opened]. In June 2025 the two announced an agreement under which Entri uses GoDaddy's Domain Connect [verified S23, search summary; the announcement itself could not be opened]. Whether a small service provider can still be onboarded by GoDaddy directly, and at what price, is **[not verified]** and can only be learnt by asking GoDaddy.

### How much it covers

- **By DNS host of websites** (W3Techs, 2026-12-24): Cloudflare 20.5%, GoDaddy Group 9.7%, United Internet 3.7% (IONOS's parent company, from memory [not verified]; the figure is the whole group, not IONOS alone). Together **33.9%** at most. For comparison: Hostinger 4.7%, Wix 3.6%, Newfold 3.5%, Amazon 3.4%, Google 2.6%, Namecheap 1.9%, Squarespace 0.9% [verified S20]. This counts the websites W3Techs surveys, not all domains.
- **By registrar of `.com` names** (June 2026): GoDaddy 52.7 million, Namecheap 13.9, Newfold 10.1, Squarespace 9.6, Tucows 9.4, IONOS 6.0, Cloudflare 3.5 [verified S24], of 166.6 million [verified S25, search summary]: GoDaddy about 32%, IONOS 3.6%. A registrar is not always the DNS host, so this is a weaker measure.
- **So:** plausibly a third of domains with Cloudflare, GoDaddy and IONOS all onboarded; about a fifth with Cloudflare alone. What share of *our* future customers that is, is unknown.

### What it would take on our side [candidate]

- One RSA key pair: the private key a new **secret** on `spectral-api`; the public key a TXT record under `speck.page` (through `infra/dns.tf`).
- The template in the public repository (it publishes our name, the record shape and `speck.page`), then one email per DNS host. Both are outward-facing, so the founder's steps.
- Code: find the zone's root, read `_domainconnect`, and **only follow it to the settings hosts of DNS hosts that have onboarded us** (a fixed list; the TXT value is the customer's and must not choose where our Worker sends requests); build and sign the address; a return address under `app.speck.page`; then today's DNS check.
- Money: $0 as far as any page read says. Anything GoDaddy or IONOS asks for is a founder decision (AP-025).

## 2. Provider APIs with the customer's consent

| Provider | What the customer must do | What we would hold | Mark |
| --- | --- | --- | --- |
| Cloudflare, OAuth | Press Authorize on Cloudflare's consent screen and pick the account. Third-party OAuth clients are new (2026-06-03): we create a client, verify our domain to make it public (permanent), and choose scopes named like API-token permissions | A client secret (for good) and, per customer, an access token for as long as the set-up takes. Whether a DNS-write scope can be limited to one zone, and token lifetimes, are **[not verified]** (the page points to an API endpoint for the scope list, which I did not call) | [verified S10] |
| Cloudflare, pasted API token | Create a token (DNS edit, one zone) by hand and paste it | That token. More work for the customer than adding one record | [not verified beyond R-0027's S19] |
| GoDaddy | Create a Personal Access Token with `domains.dns:update` and paste it. Since April 2026 an account with one domain may use the DNS API (it was ten). No delegated OAuth for third parties is described | A token that reaches **every domain in the customer's account**: "Scopes limit what a token can do, but not which resource it can reach". Expiry is optional | [verified S11, S12] |
| AWS Route 53 | Create an IAM role or user with a policy; the policy can be narrowed to one hosted zone, to named records, to record types and to create/upsert [verified S18]. Many more steps than adding a record | For a role: our own AWS account and credentials to assume it (a new outside dependency). For access keys: long-lived keys of theirs | [verified S18 for the policy; the cross-account role is [not verified] in a page I read] |
| Others (Namecheap, Porkbun, name.com, …) | Each has its own API and key rules | A key each | [not verified; not read] |

**Compared with Domain Connect:**

| | Domain Connect (synchronous) | Provider APIs |
| --- | --- | --- |
| Customer's secrets we hold | none | a token or key per customer, some reaching all their domains |
| What a leak of ours exposes | our signing key: someone could sign set-up links in our name; the customer still has to approve at their DNS host | customers' DNS: mail, websites, certificates |
| Consent screen | the DNS host's own, listing the records | Cloudflare's for OAuth; none for pasted keys |
| Code per provider | one protocol, one allow-list entry each | a client per provider |
| Covers | hosts that implement it and onboard us | any host with an API, but pasted keys are harder than one record |
| Support cost | "the button did nothing" → fall back to the record | expired and revoked tokens, wrong scopes, two-factor prompts |

**[candidate]** Do not hold customers' DNS credentials at this stage. The one case with a real consent screen and no pasted key is Cloudflare OAuth, and Cloudflare is already covered by Domain Connect.

## 3. Detecting the DNS host, and "copy these records" helpers

- **Detection, two ways.** (1) The `_domainconnect` TXT record is the protocol's own answer and says exactly whether one click is possible [verified S1]. (2) The zone's NS records name the DNS host: Vercel's are `ns1.vercel-dns.com` and so on [verified S5]. The usual names for the others (`*.ns.cloudflare.com`, `*.domaincontrol.com` for GoDaddy, `*.ui-dns.*` for IONOS, `*.registrar-servers.com` for Namecheap, `*.awsdns-*` for Route 53, `*.nsone.net` for Netlify) are from memory and **[not verified]**; check each against a real domain before shipping a table. Both are public DNS lookups over the DNS-over-HTTPS service we already call (`cloudflare-dns.com`) [code: `workers/api/README.md`, "Outside requests"]. An unknown DNS host gets today's screen.
- **What the screen could then say [candidate]:** "Your DNS is at GoDaddy" and the steps in that host's own words (where the record goes, what the fields are called, that Cloudflare needs "DNS only"). Notion does this: step-by-step instructions for GoDaddy, Namecheap, Squarespace, Cloudflare and 123-reg [verified S26].
- **Entri** (a paid aggregator): a pop-up that detects the DNS host and sets the records. Startup plan **$249 a month** for 600 domains a year, month to month; larger plans by quote; no free plan or trial is mentioned [verified S13]. Its list has 66 DNS hosts, all marked automatic, including Namecheap, Squarespace, Route 53, Netlify, Porkbun and name.com [verified S27]. For hosts without Domain Connect it "logs in automatically and applies the records on their behalf": the customer types their registrar password into Entri's window, with limits around two-factor and passkeys [verified S28, search summary]. Using it would also make Entri a holder of our customers' registrar sign-ins. **Over budget** (AP-025).
- **A free equivalent:** none found that covers hosts without Domain Connect **[not verified that none exists]**. What is free: the protocol, its public template repository, its example service and open-source libraries in Python and PHP [verified S7] (not TypeScript; the synchronous flow is one DNS lookup, one fetch and one signature).

## 4. The app at a customer's domain

### Today

- Pages are on `speck.page` (the Worker `spectral-view`), the app on `app.speck.page` (`spectral-api`). The viewer sets and reads no cookie. Every answer of the viewer carries `sandbox allow-scripts` with no same-origin permission, so a published page runs in an origin of its own that cannot read cookies or storage and sends `Origin: null` [code: `workers/view/README.md`, "Security headers"].
- The session cookie is `__Host-session` (`Secure; HttpOnly; Path=/; SameSite=Strict`, no `Domain`): only the app's own host sets or receives it. Every change needs the form token and an exact `Origin`. Sign-in is GitHub (and Google) with one fixed return address under `app.speck.page` [code: `workers/api/README.md`, "The app: sign in with GitHub"].
- `spectral-api` answers `404` on every host but its own (T-0235); the OAuth metadata for connectors names `https://app.speck.page` as issuer and `https://app.speck.page/mcp` as the resource [code: `workers/api/README.md`].
- A space connects one subdomain, for its public pages only, with one CNAME to `<token>.domains.speck.page`; at most 50 custom hostnames, 100 free [code: `workers/api/README.md`, "Connecting a domain"; R-0027 §2].
- **Same site, and what that means.** `speck.page` and `app.speck.page` are different hosts of the **same site**, so `SameSite=Strict` by itself does not separate them: an **ordinary** page on a sibling host can start requests that carry the cookie (the README's hop section calls `speck.page` a sibling "where the browser already sends the cookie"). A **published** page is not ordinary: under `sandbox allow-scripts` its origin is opaque. The reviewer of this note tried it in Chromium 158 with two sibling hosts: an ordinary page's `fetch` and navigation carried the `Strict` cookie; the same page under the sandbox sent none (other browsers not tried; I did not repeat it). So today the sandbox already keeps the session cookie away from a published page's requests, and the host-only cookie, the exact `Origin` check and the form token stand behind it.

### Sign-in on a customer's host, for every design

- **GitHub:** with wildcard matching off, "the redirect URL must exactly match the callback URL". With it on, "the redirect URL's host (excluding subdomains) and port must exactly match the callback URL" and the path must be a subdirectory, so "any subdomain or subdirectory of the callback URL will match". Wildcard matching is on by default for apps that had one callback address before 2026-08-03, and GitHub recommends turning it off [verified S16]. A customer's host is neither our callback host nor a subdomain of it, so it never matches.
- **Google:** the return address "must exactly match one of the authorized redirect URIs"; no wildcards [verified S17]. It is possible, but each customer host would have to be registered by hand in Google's console.
- **So [candidate]:** sign-in stays at `app.speck.page`. To arrive signed in at `app.theirdomain.com`: that host starts the hand-over and sets a short-lived state cookie of its own; the browser goes to `app.speck.page`, which signs the person in (or already has), makes a **one-time code** (random, single use, stored hashed, bound to the target host and that state, a life of about a minute) and returns the browser to the customer host; that host exchanges the code, inside our own Worker and database, for a **new host-only session** of its own. Only a live, verified domain may be a target. The lifetimes are suggestions; the Domain Connect specification recommends ten minutes for its own codes [verified S1], and shorter is safer.
- **Further rules for the hand-over [candidate]:**
  - the answer that receives the code carries `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, and moves the browser to a clean address at once, so the code is not left in the address bar, the history or a referrer;
  - the code is never written to a log (the address holds it, as a link id is held today);
  - the exchange happens only with the state cookie of the browser that began the hand-over, compared in constant time and used once;
  - the return to the customer host is a navigation begun on another site, so a `SameSite=Strict` cookie is not sent with it and one set by it needs the same refresh page as today's GitHub callback and the hop of the screens [code: `workers/api/README.md`].
- **What follows:** one session per host (signing out at one host does not sign out the other unless sessions are linked); and people learn to expect our sign-in behind a domain that is not ours, which a look-alike domain can imitate. The hand-over page should always show `app.speck.page` doing the sign-in.

### The main risk: the domain is not ours

This holds for designs (a) and (c) alike, and for (b). None of the rules above answers it.

- **Whoever controls the domain's DNS controls the host.** The customer, or anyone who takes over their DNS account or the domain itself, can point `app.theirdomain.com` at a server of their own, or put it behind their own Cloudflare zone and pass requests on to us, and get a valid certificate for it from any certificate authority. This is the ordinary power of a domain's owner, not a flaw in a provider.
- **The browser then gives that server the session.** `__Host-`, `HttpOnly`, `Secure`, `SameSite` and "host-only" all say "send this cookie only to this host", and the host is the right one. The exact `Origin` check and the form token are checks our Worker makes; a server in the middle makes its requests look right.
- **They need no old cookie.** Their server can begin a hand-over itself with a state of its own, receive the code in the address when the browser returns, and exchange it at our Worker. The code is single use, short-lived and bound to the host and the state, and none of that helps, **because the attacker is the host it is bound to**. A person already signed in at `app.speck.page` would see only a redirect.
- **"Live and verified" is not proof at that moment.** A live domain is looked at again about daily [code: `workers/api/README.md`, "The cron"], and a server that passes requests on can keep our checks answering as before. Whether a proxied record in front of a custom hostname passes Cloudflare's own check is discussed in R-0027 §1 (O2O) and was not tried.
- **What is lost.** If the session on the customer's host is the person's ordinary session, it is their whole account: their Personal space, every other space they belong to, their keys and connectors. Not only the customer's space. A member of a customer's space would be trusting that customer, and that customer's DNS host and registrar, with all of it.
- **Limits [candidate], none decided:**
  1. **A narrow session.** A session made on a customer host reaches only that domain's space: its pages, comments and members. No Personal space, no other space, no account, keys, connectors, sign-in ways or sharing outside it. The capability layer would have to know which host a session belongs to (AP-009).
  2. **A short life**, hours rather than 30 days, without renewal past it.
  3. **Ended when the domain stops being live**: its sessions are deleted when the domain is removed, fails its check or is taken over by a newer claim.
  4. **A confirmation on `app.speck.page` before the first hand-over** to a domain, naming it ("Sign in to Acme's space at app.acme.com? Its owner can see what you do there"), remembered per person and domain, and never skipped because the person is already signed in. It turns a silent redirect into a choice.
  5. Things that stay only on `app.speck.page`: keys, connectors (`/mcp`, `/v1`, the Allow page), account settings, domain settings themselves.
- **What the limits do not remove:** inside that space the domain's controller can still act as any member who signs in there. That may be acceptable (it is the customer's space) but it is the founder's call, and a space with members from outside the customer's organisation changes the answer.

### The three designs

| | (a) two hostnames, `pages.` and `app.` | (b) one hostname, app and pages on paths | (c) one hostname for the app, pages stay on a host we own |
| --- | --- | --- | --- |
| **Separate hosts rule** | **kept** | **given up** | **kept** |
| What protects a signed-in session from a published page | As today: the sandbox, the host-only `__Host-` cookie, exact `Origin`, form token. The two hosts are the same site, as `speck.page` and `app.speck.page` are | Only the sandbox header and the `Origin` and token checks. Page and app share an origin: **one answer that serves a person's bytes without the sandbox header is a full account take-over**. `__Host-` forces `Path=/`, so the cookie reaches every page request and the viewer would receive session cookies | Everything in (a). The page is also on another **site**, so `SameSite=Strict` would keep the cookie back even from a page served without the sandbox; with the sandbox in place Chromium already sends none (the reviewer's measurement, above), so this is a second line for a missing header, not a difference in normal use |
| New exposure | **The domain's controller can take the host's sessions (above).** Also: the customer's other subdomains are the same site as the app: they can start requests that carry the cookie (refused by `Origin` and token) and set parent-domain cookies (they cannot set a `__Host-` one) | The above, plus every future viewer route becomes app-critical | As in (a), the domain's controller included |
| Custom hostnames per customer | 2 (25 customers under the cap of 50; 50 under the free 100) | 1 | 1 for the app; 2 if they also want pages on their domain, which is (a) |
| Certificates | one per hostname, issued by HTTP validation once the CNAME exists, renewed automatically (R-0027 §3) | one | one |
| DNS records for the customer | 2 CNAMEs, or 1 wildcard CNAME (below), or one click (§1) | 1 | 1 |

**What breaks or must change, in (a) and (c) [code: `workers/api/README.md`, `workers/view/README.md`]:**

- **The host rule of `spectral-api`** (T-0235, "404 on every other host") must admit live app hosts: a change to a boundary, with its own threat model.
- **Routing.** Today every custom hostname reaches the viewer (`*/*`, R-0027 §5). An app hostname must reach `spectral-api`. How, without a route per hostname, is **[not verified]**: a per-hostname Worker route made by API needs a token with wider rights than today's; a per-hostname custom origin is now available on the Free plan [verified S29] but whether a Worker route then matches is not stated; passing the request on from the viewer would make the viewer carry cookies, which its rules forbid. It needs a trial, as R-0027's step T did.
- **The exact `Origin` check, the form token and the CSP** must use the stored host of the domain, never the request's header (the rule the viewer already follows).
- **Connectors (MCP and OAuth).** The issuer and the resource are `https://app.speck.page`. Connectors already set up keep working only if they stay there. Serving `/mcp` on customer hosts would need metadata per host and a new connector set-up per host. **[candidate]** keep connectors, `/v1` and `/mcp` on `app.speck.page` only.
- **Links the app builds from `APP_ORIGIN`:** invite links, the Allow page, the address of a restricted page, the return address of sign-in. Each needs a rule: the space's own host, or always ours.
- **Cookies:** host-only, so a person is signed in per host; `__Host-oauth-state` and the link-binding cookie stay on `app.speck.page`.
- **The cap:** two places per customer in (a).

### A wildcard custom hostname, a wildcard record, or a delegated subdomain zone

| Idea | What it would change | Cloudflare's limit and price | Mark |
| --- | --- | --- | --- |
| **Wildcard custom hostname** (`*.sp.theirdomain.com` as one object) | One hostname object and one certificate for any number of names under it | **Enterprise only** ("Wildcard custom hostnames: No" on Free, Pro and Business); price "custom". Exact names take priority over wildcards | [verified S8, S30] |
| **One wildcard CNAME at the customer** (`*.sp` → `<token>.domains.speck.page`), with two ordinary custom hostnames | **One record by hand covers `pages.sp.` and `app.sp.`** It still uses two of our hostnames. Free | No Cloudflare limit known. Whether hostname and certificate validation pass for a name answered by a wildcard CNAME, at every DNS host and for a customer who is on Cloudflare, is **[not verified]**: a trial by hand, $0 | [candidate] |
| **Delegated subdomain zone** (the customer adds NS records for `sp.theirdomain.com` pointing at us) | One step by hand, after which we could add any record under it ourselves, and the delegation proves control | Cloudflare hosts a subdomain as its own zone on **Enterprise only**. We would need another DNS host for those zones (a new dependency, and a cost per zone I did not look up), and still one custom hostname per name | [verified S9] |
| Delegating only certificate validation | What Vercel asks for wildcard domains on outside DNS: NS records for `_acme-challenge` plus a wildcard CNAME | Cloudflare's equivalent (delegated DCV) is a second record and is needed only for wildcard certificates (R-0027 §3) | [verified S31] |

Cloudflare for SaaS today: 100 hostnames included on Free, Pro and Business, $0.10 for each one more, at most 50,000; custom certificates, wildcard custom hostnames and apex proxying are Enterprise [verified S8]. The assigned quota is a soft limit: past it creation continues and the answer carries a billing warning. "Non-Enterprise plans also have an API enforcement threshold", after which the API rejects new hostnames; the quota endpoint returns it as `hard_cap` beside `allocated` and `used`. Its value is not stated [verified S32; R-0027 §2].

## 5. How others do it

| Product | Records the customer adds | Automatic set-up | Where sign-in and management live | Source |
| --- | --- | --- | --- | --- |
| Vercel | Subdomain: 1 CNAME. Root: 1 A record (and it suggests adding `www`). A TXT record only when another account already uses the domain. Wildcards need Vercel's nameservers or the `_acme-challenge` delegation | Domain Connect, for Cloudflare-managed domains since 2025-02 ("more providers coming soon") | The dashboard at `vercel.com` [not verified in the pages read; the customer's domain serves only the customer's project] | [verified S31, S21] |
| Netlify | Subdomain: 1 CNAME. Root: 1 ALIAS/ANAME/flattened CNAME or A record, plus `www` | None described for outside DNS | Netlify's own site [not verified in the page read] | [verified S33] |
| GitHub Pages | Subdomain: 1 CNAME. Root: 4 A records (and 4 AAAA), or 1 ALIAS. Verifying the domain is recommended, not required | None | `github.com` [not verified in the page read] | [verified S34] |
| Shopify | Manual: A, AAAA and a `www` CNAME; a TXT record only when ownership must be proved | **Yes, for Cloudflare, GoDaddy and IONOS only:** sign in to the DNS host from Shopify's admin and approve | Shopify's admin, not the shop's domain [not verified in the page read] | [verified S22] |
| Notion Sites | **2: a CNAME to `external.notion.site.` and a TXT record** | None; step-by-step instructions per DNS host. $10 a month per domain | Notion's own app [not verified in the page read] | [verified S26] |
| Ghost(Pro) | Subdomain: 1 CNAME to `<site>.ghost.io` (for `www`, also an A record that redirects the root) | None described | Not stated in the page read [not verified] | [verified S35] |
| Substack | One CNAME; a one-time $50 fee | None found | [not verified] | [S36, search summary only; Substack's help page refused the fetch] |

**The pattern:** one record per hostname is the norm; a second record appears only for proof of ownership or a `www` redirect. Automatic set-up, where it exists, is Domain Connect with the same three or four DNS hosts. None of the pages read describes serving the vendor's own management app on the customer's domain, but most do not say where sign-in lives, so that half of the question is weakly answered.

## 6. Candidate next steps, smallest first

All are **[candidate]**; none is decided.

| # | Step | Money | Secrets we would hold | New outside dependencies |
| --- | --- | --- | --- | --- |
| 1 | **Trial by the founder: one wildcard CNAME for two hostnames** (§4), by hand in the dashboard, deleted after, as R-0027's step T was. No code. It tells whether "one record" is possible without anyone's help | $0 (2 of the 100 for the length of the trial) | none | none |
| 2 | **Detect the DNS host and show exact instructions** on the domain screen (NS lookup, a small table of hosts checked by hand, the "DNS only" note for Cloudflare). A small code change to one screen and one capability; no estimate of time is given | $0 | none | none (the DNS-over-HTTPS service is already used) |
| 3 | **Domain Connect with Cloudflare:** the template in the public repository, a signing key, the founder's email to Cloudflare, the button on the screen for domains whose DNS is at Cloudflare. Works for today's one record and later for two | $0 as documented | 1: the signing key's private half, on `spectral-api` | the public template repository; Cloudflare's onboarding (by email, no stated time) |
| 4 | **Ask GoDaddy and IONOS for their terms** (an email each from the founder), then onboard those that are free. Vercel too if wanted (it asks for a video) | $0 to ask; any fee is a founder decision | none more | each DNS host's onboarding |
| 5 | **Design the app at a customer's domain** as its own research-and-design task with a threat model (`risk: boundary`): first what a session on a customer's host may reach (§4, the main risk); then (a) or (c); the hand-over code; the host rule; routing (needs a trial); what connectors and links do | $0 to design; (a) halves the customers that fit under the cap | none new (the hand-over code is ours and short-lived) | none |
| — | **Not now:** provider APIs and OAuth (customers' DNS credentials, §2); Entri ($249 a month, §3); wildcard custom hostnames and delegated subdomain zones (Enterprise, §4); design (b) (gives up the separate-hosts rule) | | | |

Steps 2 to 4 help today's feature (one record for pages) as much as C; step 1 matters only for two hostnames. Step 5 does not depend on them.

## Open choices for the founder

1. **Start with step 2, or go straight to step 3?** Step 2 helps every DNS host; step 3 removes the record entirely but only for Cloudflare-hosted domains at first.
2. **Publish a template under our name in the public repository and write to Cloudflare?** Both are public and outward-facing.
3. **Ask GoDaddy for its terms?** Nothing public says what it costs.
4. **For C, first: what may a session on a customer's domain reach?** The domain's controller can take it (§4, the main risk). The candidate answer is a narrow, short session that begins with a confirmation on `app.speck.page`; the alternative is to accept that a customer's domain is trusted with its members' whole accounts, which this note does not recommend.
5. **Then (a) or (c)?** (c) is the smaller first build (one hostname); (a) is what "the whole product at my domain" means. With the sandbox in place the two protect a session from a published page equally in normal use. (b) is listed only to say what it gives up.

## What could not be verified

- GoDaddy's and IONOS's terms, review and any fee for onboarding a template; whether GoDaddy still onboards small service providers directly.
- That Squarespace, Namecheap, Route 53, Netlify DNS, Porkbun and name.com do not support Domain Connect: they are absent from the project's list, and no page of theirs was found either way.
- Cloudflare OAuth: whether a DNS scope can be limited to one zone, and token lifetimes.
- The nameserver names of each DNS host other than Vercel's.
- That one wildcard CNAME validates two custom hostnames; and how an app hostname is routed to `spectral-api` without a route per hostname.
- That a `sandbox allow-scripts` page sends no `SameSite=Strict` cookie in browsers other than Chromium 158 (the reviewer's measurement; not repeated by me).
- Whether a customer's server in front of the app's hostname keeps passing Cloudflare's and our own checks (the main risk in §4 does not depend on it: pointing the name elsewhere is enough until the next check).
- That the Entri case was dismissed by agreement (a search summary).
- Where sign-in lives for the products in §5 (the pages read are about DNS and mostly do not say); Substack's and Entri–GoDaddy's own pages (both refused the fetch).
- The share of *domains* (rather than surveyed websites, or `.com` registrations) at each DNS host.

## Sources (read 2026-12-24)

Read through a fetch tool that summarises pages and quotes passages, or, where marked, as page text. "Search summary" means only a search result's summary was seen. `CF/` is `https://developers.cloudflare.com/`.

| # | Source |
| --- | --- |
| S1 | Domain Connect specification 2.3 rev. 67: https://raw.githubusercontent.com/Domain-Connect/spec/master/Domain%20Connect%20Spec%20Draft.adoc (first 100,000 of 103,505 characters) |
| S2 | IETF Internet-Draft, draft-ietf-dconn-domainconnect-04 (2026-10-07): https://www.ietf.org/archive/id/draft-ietf-dconn-domainconnect-04.txt (first half read) |
| S3 | https://www.domainconnect.org/dns-providers/ |
| S4 | CF/dns/reference/domain-connect/ |
| S5 | https://vercel.com/docs/domains/domain-connect (page text; last updated 2026-11-08) |
| S6 | https://github.com/Domain-Connect/Templates (README) |
| S7 | https://www.domainconnect.org/getting-started/ |
| S8 | CF/cloudflare-for-platforms/cloudflare-for-saas/plans/ |
| S9 | CF/dns/zone-setups/subdomain-setup/ |
| S10 | CF/changelog/post/2026-06-03-public-oauth-clients/, CF/fundamentals/oauth/create-an-oauth-client/, CF/fundamentals/oauth/authorizing-an-application/ |
| S11 | https://www.godaddy.com/resources/news/godaddy-dns-api-now-works-with-a-single-domain (2026-04-28) |
| S12 | https://developer.godaddy.com/docs/api-users/auth |
| S13 | https://www.entri.com/pricing |
| S14 | https://www.godaddy.com/resources/news/domain-connect (2019-04-25) |
| S15 | https://domainnamewire.com/2024/07/11/dns-company-files-antitrust-lawsuit-against-godaddy/ |
| S16 | https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps |
| S17 | https://developers.google.com/identity/protocols/oauth2/web-server (first 100,000 characters) |
| S18 | https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/specifying-conditions-route53.html (page text) |
| S19 | https://www.ionos.com/digitalguide/domains/domain-administration/domain-connect-protocol/ (search summary) |
| S20 | https://w3techs.com/technologies/overview/dns_server (data of 2026-12-24) |
| S21 | https://vercel.com/changelog/automated-dns-configuration-with-domain-connect (2025-02-14) |
| S22 | https://help.shopify.com/en/manual/domains/add-a-domain/connecting-domains/connect-domain-automatically |
| S23 | https://www.businesswire.com/news/home/20250618915761/en/Entri-and-GoDaddy-Announce-Agreement-to-Streamline-Domain-Configuration-for-Businesses-Worldwide (search summary; the page answered 403) |
| S24 | https://domainnamewire.com/2026/10/08/com-report-cloudflare-keeps-climbing/ |
| S25 | Verisign / DNIB.com quarterly release for Q2 2026, via https://investor.verisign.com/ (search summary) |
| S26 | https://www.notion.com/help/connect-a-custom-domain-with-notion-sites |
| S27 | https://developers.entri.com/provider-list.md |
| S28 | https://www.entri.com/connect and https://help.entri.com/articles/4591175499-dns-provider-limitations-behaviors-for-entri-connect (search summaries) |
| S29 | CF/changelog/product/ssl/ (custom origin server on Free, Pro and Business) |
| S30 | CF/ssl/reference/certificate-and-hostname-priority/ |
| S31 | https://vercel.com/docs/domains/working-with-domains/add-a-domain (page text; last updated 2026-12-01) |
| S32 | CF/cloudflare-for-platforms/cloudflare-for-saas/quotas-and-billing/ |
| S33 | https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/ |
| S34 | https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site |
| S35 | https://ghost.org/help/using-custom-domains/ |
| S36 | Web search for Substack's custom-domain help (https://support.substack.com/hc/en-us/articles/360051222571 answered 403) |
| S37 | https://news.bloomberglaw.com/antitrust/godaddy-escapes-antitrust-litigation-after-competitor-drops-case and https://domainnamewire.com/2025/02/25/godaddy-and-entri-settle-antitrust-lawsuit/ (search summary; not opened) |
