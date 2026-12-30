---
task: T-0285
author: worker
---

## Summary

`speck.page/robots.txt` has one new group, for `Googlebot`, `Googlebot-Image` and `Google-Favicon`: exactly `/`, `/favicon.ico` and `/favicon.svg`, then `Disallow: /`. All three rules end in `$`, so `/favicon.icon` or `/favicon.ico?x=1` does not match. I know of no documented reason for Google's icon fetcher to need a prefix rule. Nothing else the viewer answers changes. Code commit: `d82ed3c2a17c8de024607407a9b39418e82c4efc`.

Old (`origin/main`, 3960a69):

```
User-agent: Slackbot-LinkExpanding
User-agent: Twitterbot
User-agent: facebookexternalhit
User-agent: WhatsApp
User-agent: LinkedInBot
User-agent: Discordbot
User-agent: TelegramBot
Allow: /a/
Allow: /i/
Disallow: /

User-agent: *
Disallow: /
```

New:

```
User-agent: Slackbot-LinkExpanding
User-agent: Twitterbot
User-agent: facebookexternalhit
User-agent: WhatsApp
User-agent: LinkedInBot
User-agent: Discordbot
User-agent: TelegramBot
Allow: /a/
Allow: /i/
Disallow: /

User-agent: Googlebot
User-agent: Googlebot-Image
User-agent: Google-Favicon
Allow: /$
Allow: /favicon.ico$
Allow: /favicon.svg$
Disallow: /

User-agent: *
Disallow: /
```

Also changed:

- `scripts/smoke` compares `robots.txt` byte for byte. It now expects the new text, and waits only for the old text above (the deployed version). Its `ok:` line and that line in `smoke.test.mjs` say so.
- `workers/view/test/robots.test.mjs`: exact text; an evaluator of Google's matching (most specific group, `*`, `$`, longest rule, `Allow` on a tie). `Googlebot` moved out of the "fetch nothing" list into its own, stricter test, because its answers change by design; the "names no one else" and "Allow before Disallow" tests include the new group.
- `workers/view/test/sites.test.mjs`: the connected domain's `robots.txt` is now compared whole (it was a substring).
- `workers/view/README.md`: a `robots.txt` section, with what may not work and what to try next.

## Acceptance criteria

1. New group and what Google's three agents may fetch: `robots.test.mjs` "is exactly this text" and "lets %s fetch the home address and the two icon files and nothing else" (allowed `/`, `/favicon.ico`, `/favicon.svg`; refused pages, pictures, previews, `/s/`, `/_sdk/`, `/?x=1`, `/anything` and near misses of the three paths). Checked against mutants: dropping the `$` from `/$` or from `/favicon.ico$` fails 5 tests each. Read from the local viewer, not from production.
2. Other crawlers: the preview bots' and `*` tests are unchanged in what they assert (`Googlebot` aside, above); the exact text shows both groups byte for byte. Connected domain: `sites.test.mjs` compares the whole text; `SITE_ROBOTS_TXT` is not in the diff.
3. No other response changes: the only product code diff is the `ROBOTS_TXT` literal and a comment. Checks below pass.

## Threat model

- Wider than meant: `$` on all three `Allow` rules; refused-path list for every path family; mutant check.
- Other crawlers told something new: groups unchanged byte for byte. `Googlebot-News` and `Googlebot-Video`, not named, take the `Googlebot` group under Google's rules (they took `*` before), so they may now fetch the same three harmless paths.
- `Googlebot` leaving `*`: its group ends in `Disallow: /`.
- Indexing: headers untouched; `X-Robots-Tag: noindex, nofollow` stays on all three paths (existing header tests).
- Connected domain: unchanged, compared whole.

## How to verify

In a clone at the code commit, after `npm ci` and `npm run build:app`; all exit 0:

| Command | Result |
| --- | --- |
| `npm run check` | exit 0 |
| `scripts/deploy-guard` | exit 0 |
| `npx vitest run --project view` | 19 files, 524 tests passed |
| `npx vitest run --project workers` | 83 files, 2075 tests passed |
| `npx vitest run --project smoke` | 55 tests passed |
| `shellcheck scripts/smoke` | exit 0 |
| `scripts/work-check lint` (in the worktree, with this file) | exit 0 |

Also: the smoke's `previous` and wanted texts were compared with `cmp` against `ROBOTS_TXT` of `origin/main` and of the branch: both identical. Browser tests were not run (not allowed here; nothing they cover changes).

## Limitations and follow-ups

Whether this is enough for Google's icon service is not known.

- `/` answers `302` to the app. A crawler that follows it lands on `app.speck.page`, which is crawlable but has no icon at Google either (cause not known).
- Every response says `X-Robots-Tag: noindex, nofollow`; whether the icon service keeps an icon for a `noindex` home is not known.
- That the service obeys `robots.txt` for these agents, and that Claude's tile comes from it, rest on memory of Google's documentation and on user reports; nothing was fetched or checked here.
- The effect may take days or weeks. To check: ask Google's icon service for `speck.page` again after the deploy.

## Proposals

If the globe stays: decide on a small home page with `<link rel="icon">` instead of the redirect, or on dropping `noindex` for `/` and the two icon files. Both change more than `robots.txt`.
