---
id: T-0274
title: "Research R-0031: setting up a customer's DNS for them, and the whole app at a customer's domain"
status: in-review
objective: INIT-003
assignee: researcher
reviewer: reviewer
aps: [AP-012, AP-025]
risk: standard
---

# T-0274: research note R-0031

## Objective

The founder (2026-12-24) wants serving the whole app at a customer's domain to stay possible ("C"), agrees the app and the published pages must stay on separate hosts, but does not want a customer to set up two DNS records by hand: "Could we integrate with popular domain providers like godaddy, AWS, cloudflare, etc. so we can configure the DNS for them to remove that friction?"

Write `docs/research/R-0031-dns-setup-and-app-on-a-domain.md`: evidence and options, no decisions (candidates are marked as candidates).

## Scope

1. **One-click DNS set-up.** Domain Connect (the open protocol): how the synchronous and asynchronous flows work, what a service provider must publish (template, where templates are hosted and reviewed), which DNS providers support it today as DNS providers (check GoDaddy, Cloudflare, IONOS, Squarespace/Google Domains' successor, Namecheap, AWS Route 53, Vercel, Netlify DNS, Porkbun, name.com and any other large ones) with a source and a date for each, what share of domains that plausibly covers, onboarding steps and cost for a service provider (per provider, including any review, contract or fee), and whether one template can add two records at once.
2. **Provider APIs with the customer's consent** (OAuth to Cloudflare, GoDaddy API, Route 53 through an IAM role or access keys, others): what each needs from the customer, what we would have to hold (tokens, keys) and for how long, and the security and support cost of holding them. Compare with Domain Connect.
3. **Detecting the provider** from the domain's nameservers so the screen can offer the right path (one click where supported, exact per-provider instructions otherwise), and what "copy these records" helpers others use (for example Entri, a paid aggregator: what it costs; any free equivalent).
4. **The app at a customer's domain.** Given Spectral Plane today (pages on `speck.page`, the app on `app.speck.page`; published pages are untrusted HTML served with `sandbox allow-scripts` and no same-origin permission; the session cookie is `__Host-session`; every change needs a form token and an exact `Origin`; sign-in is GitHub OAuth with fixed redirect addresses; Cloudflare for SaaS custom hostnames, one per space today, 50 overall, free up to 100): the designs for C — (a) two hostnames per customer (for example `pages.` and `app.`), (b) one hostname with the app and pages on separate paths, (c) one customer hostname for the app with pages staying on a host we own — with for each: what protects a signed-in session from a published page, how sign-in hands a session over to the customer's host (one-time code, token lifetimes, what each OAuth provider allows for redirect addresses), what it costs in custom hostnames against the free 100 and the present cap of 50, certificate issuance, and what breaks (MCP/OAuth connector addresses, invite links, emails, cookies' scope). State plainly which of these keeps the "separate hosts" rule and which gives it up, and what a wildcard custom hostname or a delegated subdomain zone (NS delegation of e.g. `sp.theirdomain.com` to us) would change, with Cloudflare's current limits and prices for each.
5. **How others do it** (at least four of: Vercel, Netlify, GitHub Pages, Webflow, Notion sites, Substack, Shopify, Ghost, Framer): one record or two, automatic set-up or not, where sign-in lives.
6. A short list of **candidate next steps**, smallest first, each with its cost in money (must fit the $15 monthly budget; anything that charges needs the founder), in secrets we would hold, and in new outside dependencies.

## Rules

- Evidence over opinion: every factual claim about a provider or a price has a link and the date read (2026-12-24 or later). Mark what could not be verified.
- No sign-ups, no API calls to any provider, no charges, no resources created. Reading public documentation only.
- Match the form of the newest notes in `docs/research/` (headings, how claims are marked, a summary at the top of at most 15 lines written for the founder).
- Also add the note to whatever index of research notes the repo keeps, if there is one.

## Acceptance criteria

1. The note answers the six questions, with sources, and its summary lets the founder choose a next step without reading the rest.
2. `scripts/work-check lint` passes.

## Budget / stopping condition

Stop and report if answering a question would need a sign-up, an API call to a provider or a charge.

Review rounds: 1
