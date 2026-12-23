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
5. Which real subdomain to test with (step T)?

(Enabling Cloudflare for SaaS was question 5; the founder enabled it on 2026-12-23.)

## Round 2 (note revision 2)

- **C1:** the two wrong reasons are gone. §1 says a subdomain of our zone can be a custom hostname, so `connectDomain` refuses our names itself. §7 says the boundary rests on the host check (`isAppHost`), not on routing. New build D0: `spectral-api` answers 404 on every host but the app's and `workers.dev`, before any route.
- **C2:** §2 and §8: a row is kept and counted until Cloudflare confirms the delete; the place is reserved in one statement before the call; the nightly cron compares with Cloudflare's `used`. The "$0 whatever the app does" sentence is replaced by the remaining risk in numbers.
- **Suggestions 1 to 13:** all taken into the note (founder already enabled; wildcard test before D3 with exact steps; rollback rule; decline paid add-ons; board page and `linkIdIn`; no preview tags on domains until D5; live-page policy; claim replacement takes over `cf_id`; account joins; suspended `/`; pinned links; host normalisation; "set it to DNS only").
- Newly read for this round: the domain-support and custom-hostname status-code pages (S33, S34), and the quota section of S11 again.
- Taken on the executive's word, not checked: that the founder enabled the product on 2026-12-23.

`scripts/work-check lint` passes.
