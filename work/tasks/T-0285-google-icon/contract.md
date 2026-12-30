---
id: T-0285
title: "Google's crawlers may fetch the home address and the two icon files of speck.page"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-017]
risk: boundary
---

# T-0285: let Google's icon service see the planet

## Objective

Claude's connector settings show a letter instead of our planet. User reports (not Anthropic's documentation) say that tile comes from Google's icon service for the domain `speck.page`. On 2026-12-30 that service answered its default globe for `speck.page` (the founder's check; the executive's fetch got a 404 with the 726-byte default picture for both `speck.page` and `app.speck.page`). `speck.page/robots.txt` tells every crawler but the link-preview bots to stay out of everything.

Founder decision (FDN-127, 2026-12-30): "I think we need to allow Google's crawlers to fetch the home address and 2 icon files of spec.page."

## Scope

- `workers/view/src/index.ts`, `ROBOTS_TXT` (the one for `speck.page`): a group for the user agents `Googlebot`, `Googlebot-Image` and `Google-Favicon` that allows exactly `/$`, `/favicon.ico` and `/favicon.svg` and disallows everything else. The link-preview group and the `*` group stay as they are, byte for byte.
- `SITE_ROBOTS_TXT` (connected domains, FDN-106) does not change. The app's `robots.txt` does not change.
- No response other than `robots.txt` on `speck.page` changes: same statuses, bodies and headers (the `X-Robots-Tag: noindex, nofollow` header stays everywhere, including on the three paths).
- Tests in `workers/view/test/`: the exact new text; that under the robots rules (longest match, as Google reads them) each of the three user agents is allowed `/`, `/favicon.ico`, `/favicon.svg` and refused `/a/x`, `/i/x`, `/a/x/preview.jpg`, `/_sdk/x`, `/robots.txt`-irrelevant, `/?x=1` and `/anything`; that a connected domain's `robots.txt` is unchanged.
- `scripts/smoke`: if it compares `robots.txt`, update it with its test.
- Docs: `workers/view/README.md`; note in the README that this may not be enough (the app's hostname is crawlable and has no icon at Google either, cause not yet known) and what to try next (see result).

## Threat model

The boundary is what the public viewer serves and to whom it says "keep out". `robots.txt` is advice to crawlers, not access control: every public page is already reachable by anyone with its link, and nothing private is served by the viewer. What could go wrong:

- A rule that is wider than meant lets Google crawl published pages or pictures (`/a/…`, `/i/…`), so a public page that was only shared by link could be read by a search crawler. Guard: `Allow: /$` uses the end anchor; a test evaluates the rules the way Google does (longest matching rule wins; `Allow` wins a tie) for every path family the viewer serves.
- The new group changes what the link-preview bots or other crawlers are told (a crawler uses only the most specific group that names it). Guard: those groups are unchanged byte for byte, and a test shows a preview bot and an unnamed crawler get the same answers as before.
- `Googlebot` is named in a group now, so it no longer falls under `*`: its group must itself end with `Disallow: /`.
- Indexing: the `X-Robots-Tag: noindex, nofollow` header stays on every response, so even the allowed paths are not offered for search results.
- A connected domain must not change (FDN-106).

## Acceptance criteria

1. `GET https://speck.page/robots.txt` (the viewer on its own host) has the new group; for each of the three Google user agents exactly `/`, `/favicon.ico` and `/favicon.svg` are allowed and everything else refused, shown by a test that applies Google's matching rules.
2. The link-preview bots and every other crawler are told what they were told before; a connected domain's `robots.txt` is unchanged.
3. No other response of the viewer changes. `npm run check`, `scripts/deploy-guard`, the view, workers and smoke projects pass.

## Budget / stopping condition

If anything beyond `robots.txt` would have to change for this to work, stop and report it; do not change headers or the home address's redirect.

Review rounds: 0
