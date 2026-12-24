# T-0274 result

`docs/research/R-0031-dns-setup-and-app-on-a-domain.md` answers the six questions; nothing in it is a decision. No product code, no sign-up, no call to any provider's API, no charge, no resource. The repository keeps no index of research notes (none found under `docs/` or in a README), so none was changed.

## Answered

1. **One-click DNS set-up (§1).** Domain Connect: discovery, the synchronous and asynchronous flows, signing, the template and the public template repository, onboarding per DNS host, and that one template can add two records. Live as DNS providers: Cloudflare, GoDaddy, IONOS, Vercel, WordPress.com, NameSilo, Plesk and four small hosts. Cloudflare, GoDaddy and IONOS host DNS for 33.9% of the websites W3Techs surveys.
2. **Provider APIs (§2).** Cloudflare OAuth clients (new in 2026), GoDaddy tokens (reach every domain of the account), Route 53 policies; what we would hold; a comparison with Domain Connect.
3. **Detection and helpers (§3).** `_domainconnect` and NS lookups; Entri at $249 a month; no free equivalent found.
4. **The app at a customer's domain (§4).** Today's design; why sign-in must stay on our host (GitHub and Google return addresses); a hand-over by one-time code; designs (a), (b), (c) with what protects the session, hostnames against the cap, certificates and what breaks; (a) and (c) keep the separate-hosts rule, (b) gives it up; wildcard custom hostnames and subdomain zones are Enterprise-only.
5. **How others do it (§5).** Vercel, Netlify, GitHub Pages, Shopify, Notion Sites, Ghost(Pro), Substack.
6. **Candidate next steps (§6)**, smallest first, each with money, secrets and outside dependencies.

## Read (all 2026-12-24)

- Code and docs: `AGENTS.md`, `work/README.md`, the contract, `docs/research/R-0027`, `R-0030`, `workers/view/README.md` (routes, "A connected domain", security headers), `workers/api/README.md` (the host rule, sign-in and sessions, OAuth for connectors, "Connecting a domain").
- The web: the source table at the end of the note (S1 to S36). Most pages were read through a fetch tool that summarises and quotes; S5, S18 and S31 as page text; S19, S23, S25, S28 and S36 only as search summaries.

## Not verified

- GoDaddy's and IONOS's terms, review and any fee for onboarding a Domain Connect template; whether GoDaddy still onboards a small service provider directly (a 2024 lawsuit alleges holds and charges; that is one party's claim).
- That Squarespace, Namecheap, Route 53, Netlify DNS, Porkbun and name.com lack Domain Connect: they are absent from the project's list; no page of theirs says either way.
- Cloudflare OAuth: whether a DNS scope can be limited to one zone, and token lifetimes (the scope list is behind an API endpoint, not called).
- Nameserver names per DNS host, except Vercel's.
- That one wildcard CNAME validates two custom hostnames; how an app hostname would be routed to `spectral-api` without a route per hostname. Both need a trial by hand.
- Where sign-in lives for the products in §5 (the DNS pages mostly do not say).
- Substack's help page and the Entri–GoDaddy announcement (both answered 403); the last 3,505 characters of the specification and the second half of the IETF draft were not read.
- The share of all domains per DNS host (only surveyed websites and `.com` registrations by registrar were found).

## Questions for the founder (from the note)

1. Start with detection and exact instructions (step 1), or go straight to Domain Connect with Cloudflare (step 3)?
2. Publish a template under our name in the public repository and write to Cloudflare?
3. Ask GoDaddy for its terms?
4. For the app at a customer's domain: (a) two hostnames or (c) one hostname for the app?

## Round 2 (note revision 2)

Each point of `verification.md` was checked against its source again before changing the note.

- **Blocking 1 (the main risk of C):** right, and missing in revision 1. §4 has a new part, "The main risk: the domain is not ours": whoever controls the domain's DNS can put their own server behind the app's hostname, receive that host's session cookies, and begin the hand-over and exchange the code themselves; if the session is the person's ordinary one, the whole account is exposed; (a), (b) and (c) alike. Candidate limits, marked as candidates: a session that reaches only that domain's space, a short life, ended when the domain stops being live, a confirmation on `app.speck.page` naming the domain, and keys, connectors and account settings only on our host. It is summary point 8, a row of the designs table, the first thing step 5 must settle and a new open choice put before "(a) or (c)".
- **Blocking 2 (S15):** right. The page was fetched again for its exact words: "according to the lawsuit, GoDaddy is now asking companies that use Domain Connect to make changes on domains registered at GoDaddy to pay a fee." The invented quotation is gone; the note quotes the page and the summary says "asks for a fee", as one party's allegation. Added, as a search summary not opened (S37): the case is reported dismissed with prejudice by a joint filing on 2025-02-24.
- **GitHub's rule:** fetched again and quoted exactly (host "excluding subdomains", so subdomains of the callback host match). The conclusion stands.
- **SameSite and sandboxed pages:** the "Worth knowing" paragraph is rewritten. It reports the reviewer's Chromium 158 measurement as theirs (I did not repeat it; other browsers not tried). Design (c) is now "kept", and its cross-site advantage is described as a second line for a missing sandbox header.
- **The hand-over:** `no-referrer`, `no-store`, a clean address at once, the code out of logs, the exchange tied to the browser's state cookie, and the refresh page that `SameSite=Strict` needs.
- **Cloudflare ignores `state`** in the apply address: said in §1, with a value inside the signed `redirect_uri` as a candidate.
- **Order of steps:** the trial by hand is now step 1 and detection step 2; "a day's work" is removed and no estimate is given.
- **Summary wording:** point 2 says "the websites W3Techs surveys" and "IONOS's parent group"; the sign-in point no longer says "cannot" for Google.
- **Quota:** §4 now says non-Enterprise plans have an API enforcement threshold (`hard_cap`), fetched again from S32.
- Not done by me and taken from the review: the Chromium measurement.

`scripts/work-check lint` passes.
