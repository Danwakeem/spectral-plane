---
task: T-0285
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: b45273fd8b11a882e12832b8d96ed8711e54ec57
verdict: pass-with-notes
---

# Verification of T-0285

All three acceptance criteria hold and nothing blocks. No published page, picture, preview, state address or SDK file becomes allowed to any crawler. Whether Google then shows the planet cannot be shown before the deploy.

## Commands

In a scratch clone at the reviewed head (hash confirmed), after `npm ci` and `npm run build:app`:

| Command | Exit | Result |
| --- | --- | --- |
| `npm run check` | 0 | |
| `scripts/deploy-guard` | 0 | |
| `shellcheck scripts/smoke` | 0 | |
| `npx vitest run --project view` | 0 | 524 passed |
| `npx vitest run --project workers` | 0 | 2075 passed |
| `npx vitest run --project smoke` | 0 | 55 passed |

Browser tests were not run (not allowed here).

## Threat model

**A rule wider than meant: no.** I wrote my own evaluator (Python: group by token, longest rule, `Allow` on a tie, `*`, `$`, percent-encoding) and ran it on the text the viewer served at main and at the head, over 51 paths. These were every family in the router plus near misses (`/?x`, `/?`, `//`, `/%2F`, `/favicon.ico?x`, `/favicon.icon`, `/favicon.ico/`, `/FAVICON.ICO`, `/a`, `/a/`, `/index.html`, `/s/…`, `/_sdk/…`). Googlebot gains `/`, `/favicon.ico`, `/favicon.svg` and nothing else. `/favicon%2Eico` also matches, being the same address under the encoding rule. 200,000 random paths found nothing wider. Google's documentation gives this exact case: for `allow: /$` with `disallow: /`, the root takes `allow: /$` and `/page.htm` takes `disallow: /`.

**Which crawlers use the new group.** Tokens are from Google's crawler pages, updated 2026-12-04.

| Crawler | Group at main | Group now | Gained |
| --- | --- | --- | --- |
| Googlebot, Googlebot-Image | `*` | its own | the three paths |
| Googlebot-News, Googlebot-Video | `*` | `Googlebot` (documented second token) | the three paths |
| Google-InspectionTool, Google-CloudVertexBot | `*` | `Googlebot` (documented second token) | the three paths |
| Storebot-Google, GoogleOther (and -Image, -Video), Google-Extended | `*` | `*` | nothing |
| AdsBot-Google, Mediapartners-Google | none: they ignore `*` | none | nothing (no rule ever applied to them) |
| Applebot | `*` | `Googlebot` (Apple's own fallback) | the three paths |

**`Google-Favicon` is not a documented robots token.** Google lists "Google Favicon" among its retired crawlers, with the robots.txt tokens `Googlebot-Image` and `Googlebot`. The favicon page says: "Googlebot must be able to crawl the home page, follow any redirects from there to the page where the favicon is specified, and Googlebot-Image must be able to crawl the favicon file." The two other lines therefore do the work; the `Google-Favicon` line is harmless.

**Other crawlers' instructions: unchanged.** Removing the new group from the served text gives main's text byte for byte. The seven preview bots, bingbot, GPTBot and an unnamed crawler get the same answer as at main on all 51 paths. Google documents group order as irrelevant. Python's standard parser, which stops at the first matching rule, also gives Discordbot and bingbot the same answers. For Googlebot it adds only the three paths and spellings of them. The one exception is Applebot, in the table: Apple says it follows Googlebot's instructions when it is not named. It gains only the three harmless paths.

**Other responses: unchanged.** I ran both versions in the view test harness from the same directory and compared status, headers and body for 252 requests: 21 paths, `GET`, `HEAD` and `POST`, on `speck.page`, a live connected domain, an unknown host and the workers.dev host. Only `robots.txt` on the viewer's own two hosts differs, in body and length. (`Connection`, which varies between runs, was left out.) `X-Robots-Tag` stays, the connected domain's `robots.txt` is the same, and no file of the app is in the diff.

## `scripts/smoke`

The comparison is still `cmp` against a text written out in full, and only main's exact text is waited for. The deploy step sends out the API, then the viewer, then smoke runs, so an old viewer may answer for a moment. I tried this with a proxy (scratch tests, not committed):

- old, old, new, old, then new: passes, after 3 new answers in a row;
- the old text for ever: fails when the budget ends;
- eight wrong texts: each fails at once. They were a dropped `$` (two), no `Disallow: /`, `Allow: /a/` added, the preview group changed, an extra newline, one wrong answer after two right ones, and an empty body.

So it does not fail on the deploy that brings the change, unless the viewer takes longer than the 60 s that every gate allows. It cannot pass on a wrong text. The committed smoke test still has its row for a wrong `robots.txt`.

## Tests

Only `Googlebot` left the "fetch nothing" list, for a test of its own; no assertion for another crawler was weakened, and the connected-domain test is stricter. Each of these mutations fails `robots.test.mjs` or `sites.test.mjs`: dropping each of the three `$`, dropping the group's `Disallow: /`, adding `Allow: /a/`, dropping `Allow: /i/` from the preview group, dropping Twitterbot, and adding a Googlebot group to the connected domain's text.

## README

Honest: it says this may not be enough and names the `302`, the `noindex` header and the wait. It does not claim success.

## Blocking findings

None.

## Suggestions

1. `workers/view/README.md`: say that Applebot follows Googlebot's group, so "everyone else may fetch nothing" is not quite true, and that Google-InspectionTool and Google-CloudVertexBot use it as well as News and Video. `robots.test.mjs` says Applebot may fetch nothing, which is true of the text but not of what Apple documents.
2. The README could say that `Google-Favicon` is not a documented token and that `Googlebot-Image` is the one that counts.
3. If the globe stays, start from Google's favicon page. It wants a `<link>` to the icon on the home page or on the page its redirect leads to, so the app's home page and icon matter. It also does not list SVG among the supported formats, so `/favicon.ico` is the file that counts.
