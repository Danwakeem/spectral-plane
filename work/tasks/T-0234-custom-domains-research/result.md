# T-0234 result

`docs/research/R-0027-custom-domains.md` answers items 1 to 10 and records FDN-101 to FDN-103 (given by the coordinator during the task). No product code, no Cloudflare API call, no cloud resource.

## Read (all 2026-12-23)

- Code: `workers/view/src/{index,security-headers,header-constants}.ts`, `workers/view/{wrangler.jsonc,README.md}`, `workers/api/src/view.ts`, parts of `store.ts`, `app-react.ts`, `capabilities.ts`, `workers/api/wrangler.jsonc`, `infra/*.tf`, `infra/inventory.json`, parts of `infra/MANUAL.md`, `scripts/deploy-guard` and `scripts/infra-gate`, migrations.
- Cloudflare's and DNS providers' pages: the source table at the end of the note. Cloudflare pages were read through its documentation search and a fetch tool that summarises; Namecheap, GoDaddy forwarding, DNSimple and the "$0.10 a month" wording rest partly on search summaries.

## Not verified

- That Cloudflare validates a CNAME to a per-claim name under a wildcard target (the one-record ownership rule rests on it; fallback in §4).
- That `wrangler deploy` leaves dashboard Worker routes in place.
- The `speck.page` zone's own plan; how long a certificate takes; that certificates cost nothing (no charge is listed); that no narrower token permission exists.
- Root domains: whether an ALIAS or flattened root validates without TXT; GoDaddy having no ALIAS; Squarespace having taken over Google Domains.
- Dashboard labels in the founder's steps.

## Questions for the founder (recommendation)

1. Which public pages are listed: only those with a short name (recommended), or all public pages?
2. Public pages only on custom domains? (yes)
3. Let search engines index custom domains? (no, for now)
4. Packaging: free now, one domain per space, cap 50; paid package before inviting others.
5. Turn on Cloudflare for SaaS, with payment details, at build D4? (yes; $0 under 100 domains)
6. Which real subdomain to test with at D4?

## Lint

`scripts/work-check lint` **fails** with one violation: this task's `contract.md` has no `## Scope` heading (it was committed that way, in `e6f1fca`). The assignee may change only the contract's `status:` line, so it is left for the executive: add the heading, then lint again. No other violation.
