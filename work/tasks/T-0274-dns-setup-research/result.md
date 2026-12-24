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

`scripts/work-check lint` passes.
