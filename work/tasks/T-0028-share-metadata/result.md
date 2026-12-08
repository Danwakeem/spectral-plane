---
task: T-0028
author: worker
---

## Summary

Publishing now refuses a page that lacks a non-blank title, description, `og:title` or `og:description`, over HTTP and MCP alike (as amended under the contract's "Changes"). `speck.page/robots.txt` lets seven link-preview bots fetch `/a/` and nothing else; everyone else stays disallowed. `X-Robots-Tag: noindex, nofollow` and the CSP are unchanged. Nothing was published to production.

Files:

- **Rule:** `packages/core/src/share-metadata.ts` (new), called from `capabilities.ts`; `sdk.ts` exports its character-reference decoder; `index.ts` exports the example.
- **Told first:** the `publish_artifact` description (`workers/api/src/mcp.ts`), `workers/api/README.md`, and the help text of `scripts/agent-publish` (help only).
- **robots.txt:** `workers/view/src/index.ts`, `workers/view/README.md`.
- **Smoke:** both test pages carry the metadata, and it compares `robots.txt` with its own copy of the rules.
- **R-0003:** revision 6.6, §1.1 route line, §1.4 rule and bot table.
- **Tests:** three new files (`share-metadata.test.ts`, `robots.test.mjs`, `share-example.test.mjs`); existing tests that publish now include the metadata.

### Choices

- **Parser:** the runtime's `HTMLRewriter`; no new dependency. It excludes comments and raw text itself, and reports an element's namespace, which is how an SVG `<title>` is ignored.
- **Position is not checked:** one non-blank copy of each tag anywhere is enough.
- **No maximum lengths:** apps cut long text to fit, each differently, and a page is already capped at 1 MiB. A limit would only refuse valid pages.
- **Cost:** JavaScript is called only for `title` and `meta` elements, and the page is read in 4 KiB chunks until all four are found, then cancelled. Measured in local `workerd`: a typical 30 KiB page, or 1 MiB with the tags first, 3 ms; 1 MiB of tiny elements before the tags, 11 ms.
- **Parser gives up:** `HTMLRewriter` throws on some markup (`<select>` holding `<noscript>` or an SVG `<title>`, both valid, or `<xmp>`). The page is then accepted. In probes, every give-up threw and none was silent, while complete reads reached the end even with unclosed markup.
- **Order:** the check runs after the SDK check, so existing refusals keep their messages.

### Review round 1

The first version decided where the head ends, without a document tree. The executive replaced that requirement, and the code for it is deleted: `share-metadata.ts` went from 123 lines (92 of code) to 78 (57), and is 102 (74) after round 2.

| Finding | Now |
| --- | --- |
| 1. Self-closing SVG tags in a head template hid the metadata | No nesting is tracked; regression tests for `<title/>`, `<style/>`, `<script/>` |
| 2. A whitespace reference split at 4 KiB ended the head | No head, no pieces; each value is decoded once, when complete. Tested at every offset around 4 KiB |
| 3. Stray end tags; `&ThinSpace;` | Position no longer matters; other named whitespace references are out of scope (contract) |
| 4. A huge template took 1.08 s | About 9 ms; a test bounds it at 200 ms |
| 5. "Add" didn't repair a blank tag | The error says "Add or fill in", and one non-blank copy is enough, so adding the shown tags repairs it (tested) |
| 6. An old `robots.txt` on the first deploy fails the smoke | **Accepted risk** (contract): both Workers would roll back and the deploy be run again. No wait added |

### Review round 2

| Finding | Now |
| --- | --- |
| 1. Valid `<select>` markup made the parser give up before the tags, and the page was refused | A page the parser can't finish is accepted (contract). The reviewer's two pages publish over HTTP and MCP |
| 2. A 1 MiB page of labelled SVG groups after the tags took about 350 ms | 3 ms: reading stops once all four are found. A test holds it to the 200 ms bound |

**The accepted slow case got slower.** With 45,000 labelled SVG groups *before* the tags (or tags missing), the check now takes about 1,070 ms, against about 350 ms before. It is the same at any chunk size: handler calls cost about three times more when the parser's source is a JavaScript stream, which feeding chunks and cancelling needs.

## Acceptance criteria

1. **Met, as amended.** `share-metadata.test.ts`, over HTTP and MCP: each of the four tags missing, empty, blank, blank character references, only blank copies, or only in a comment, script, style, noscript or textarea is refused, the error names exactly that tag, and nothing is stored. Only SVG titles are refused. Accepted: each tag in the body or a template, beside blank copies, any attribute order, quoting and letter case, character references in values and names, a byte order mark, CRLF, and more.
2. **Met.** The core's example, and the copies in the README and the script help, each publish; the copies must equal the core's (`share-example.test.mjs`).
3. **Met.** 31 planted defects against the current rules, each failing at least one test (run as `vitest run share robots`). For round 2's two changes: a page the parser gave up on judged anyway, or answered with a 500; no early stop; stopping after the first chunk; sending only the first chunk; a title judged piece by piece. Also: each of the four tags not required; blank meta or title accepted; spaces not trimmed; references not read in values or names; `&nbsp;` not blank; names case-sensitive; SVG title counted; only the first title judged; a later blank copy cancelling; a JavaScript call for every element; the message saying only "add"; publish not calling the check; example missing from the tool description; help example drifting; and for robots.txt: bots allowed everything or nothing, everyone allowed, a bot dropped or added, `Disallow` before `Allow`. The per-element one first survived a 500 ms bound (it costs about 370 ms), so the bound is now 200 ms.
4. **Met.** `robots.test.mjs` applies RFC 9309 group selection and longest-match to the served file: each listed bot reaches `/a/…` and not `/`, `/a`, `/_sdk/…` or others; `Googlebot`, `GPTBot`, `ClaudeBot`, `Slackbot`, `meta-externalagent` and others reach nothing.
5. **Met** locally (output below); CI on the PR.
6. **After merge.** Not yet checked. Today's live file is `User-agent: *` / `Disallow: /`.

### Bots

| Token | Own documentation |
| --- | --- |
| `Slackbot-LinkExpanding` | [Slack](https://api.slack.com/robots): token documented; does **not** honor robots.txt |
| `facebookexternalhit` | [Meta](https://developers.facebook.com/docs/sharing/webmasters/web-crawlers): token documented; may bypass robots.txt for security checks |
| `Twitterbot` | [X, archived 2023-12-31](http://web.archive.org/web/20231231224701id_/https://developer.twitter.com/en/docs/twitter-for-websites/cards/guides/getting-started): token documented; respects robots.txt. The live page is gone |
| `WhatsApp` | [Meta](https://developers.facebook.com/docs/whatsapp/link-previews): user agent documented; robots.txt behaviour **unverified** |
| `LinkedInBot` | Token in [LinkedIn's own robots.txt](https://www.linkedin.com/robots.txt); behaviour **unverified** |
| `Discordbot` | **Unverified**: no first-party documentation found |
| `TelegramBot` | **Unverified**: no first-party documentation found |

All seven are listed on the executive's instruction (2026-12-07).

## How to verify

```bash
npm ci --ignore-scripts && npm run check
npx vitest run share robots
npm test && npm run test:browser
scripts/agent-git fetch origin && TMPDIR=/tmp scripts/ci-local
```

`scripts/ci-local` at `8e93eac` merged into `1ea04c1` (only this record changed after it; its one warning was the reviewer's uncommitted `verification.md`):

```text
agent-publish.test: 478 passed, 0 failed
 Test Files  14 passed (14)
      Tests  926 passed (926)
 Test Files  4 passed (4)
      Tests  45 passed (45)
PASS  1 lint (default bash)
PASS  2 tests (default bash)
PASS  4 shellcheck
PASS  5 contract-diff
PASS  6 deploy guard
PASS  7 node (npm ci, check, test)
PASS  8 workflow YAML
PASS  9 infra guard
PASS  10 OpenTofu (fmt, init -backend=false, validate)
ci-local: PASS
```

## Limitations and follow-ups

- **Follow-up (reviewer's suggestion, round 3):** tell errors in our own handlers apart from parser bailouts, or at least surface a safe diagnostic that holds no artifact content. Today any read or cancel error accepts the page, so a future bug in a handler could silently stop all refusals, and a planted one left the tests green. No such fault is known in the current code.
- **No real preview was observed.** No app was sent a link, so what each one shows, and whether `noindex` affects it, is untested.
- **For the increment 2 design (images and URL):**
  - [WhatsApp](https://developers.facebook.com/docs/whatsapp/link-previews) lists `og:title`, `og:description`, `og:url` and `og:image`, says missing its requirements "may risk the link to be not previewed", and that it may fall back to a smaller preview but this "should not be relied on". It wants the image under 600 KB, at least 300 px wide, 4:1 or narrower, at an absolute URL. It reads the head only within the first 300 KB.
  - [LinkedIn](https://www.linkedin.com/help/linkedin/answer/a521928) lists `og:image` among the tags that "must exist", with `og:title` and `og:description`.
  - So previews in those two may be plain or absent until the platform can supply an image and URL.
- The 300 KB WhatsApp bound is advice in the README ("early in the document"), not enforced.
- A tag in the body or a template publishes, though a preview app may not read it there.
- A page the parser can't finish is accepted even if it has no metadata at all.
- Named whitespace references other than `&nbsp;`, `&Tab;` and `&NewLine;` are not read as blank. This is not a security control.
- An SVG title is told apart by namespace, so an HTML `<title>` under an SVG `<foreignObject>` counts (the reviewer's suggestion; left as it is).
- The time bound is wall-clock. A very slow runner could fail it without a defect.
- Artifacts already published are unchanged.

## Proposals

none
