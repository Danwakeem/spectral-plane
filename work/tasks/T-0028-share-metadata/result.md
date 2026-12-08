---
task: T-0028
author: worker
---

## Summary

Publishing now refuses a page whose head lacks a title, description, `og:title` or `og:description`, over HTTP and MCP alike. `speck.page/robots.txt` lets seven link-preview bots fetch `/a/` and nothing else; everyone else stays disallowed. `X-Robots-Tag: noindex, nofollow` and the CSP are unchanged. Nothing was published to production.

Files:

- **Rule:** `packages/core/src/share-metadata.ts` (new), called from `capabilities.ts`; `sdk.ts` exports its character-reference decoder; `index.ts` exports the example.
- **Told first:** the `publish_artifact` description (`workers/api/src/mcp.ts`), `workers/api/README.md`, and the help text of `scripts/agent-publish` (help only).
- **robots.txt:** `workers/view/src/index.ts`, `workers/view/README.md`.
- **Smoke:** both test pages carry the metadata, and it compares `robots.txt` with its own copy of the rules.
- **R-0003:** revision 6.6, §1.1 route line, §1.4 rule and bot table.
- **Tests:** three new files (`share-metadata.test.ts`, `robots.test.mjs`, `share-example.test.mjs`); existing tests that publish now include the metadata.

### Choices

- **Parser:** the runtime's `HTMLRewriter`; no new dependency. It tokenizes but builds no tree, so the module decides where the head ends: at the first element or text that can't be in a head. Metadata between `</head>` and `<body>` counts, because a browser moves it into the head.
- **First one wins:** only the first of each tag is judged.
- **No maximum lengths:** apps cut long text to fit, each differently, and a page is already capped at 1 MiB. A limit would only refuse valid pages.
- **Cost:** the parser is fed 4 KiB pieces and stops after the head. Without that, a 1 MiB page of tiny elements took 1,112 ms in local `workerd`; with it, 10 ms. A typical 30 KiB page takes 2 ms.
- **Parser errors:** `HTMLRewriter` throws on some body markup (`<select><xmp>`), which first showed as a 500 on a valid page. The error is caught and the head read so far is judged.
- **Order:** the check runs after the SDK check, so existing refusals keep their messages.

## Acceptance criteria

1. **Met.** `share-metadata.test.ts`, over HTTP and MCP: each of the four tags missing, empty, blank, blank character references, only in a comment, script, style, template, noscript or body is refused, the error names exactly that tag, and nothing is stored. Accepted: any attribute order, quoting and letter case, character references in values and names, a byte order mark, CRLF, tags split across parser pieces, and more.
2. **Met.** The core's example, and the copies in the README and the script help, each publish; the copies must equal the core's (`share-example.test.mjs`).
3. **Met.** 27 planted defects, each failing at least one test (run as `vitest run share robots`): each of the four tags not required; blank values accepted; references not decoded; no-break spaces not blank; names case-sensitive; elements or text not ending the head; `&nbsp;` as head whitespace; template or noscript content counted; end tags not tracked; last tag wins; byte order mark kept; parser errors not caught; only the first piece read; publish not calling the check; example missing from the tool description; help example drifting; and for robots.txt: bots allowed everything or nothing, everyone allowed, a bot dropped or added, `Disallow` before `Allow`.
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

`scripts/ci-local` at `6f456e3` on base `f823e59` (only this record and the status line changed after it):

```text
agent-publish.test: 478 passed, 0 failed
 Test Files  14 passed (14)
      Tests  916 passed (916)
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

- **No real preview was observed.** No app was sent a link, so what each one shows, and whether `noindex` affects it, is untested.
- **For the increment 2 design (images and URL):**
  - [WhatsApp](https://developers.facebook.com/docs/whatsapp/link-previews) lists `og:title`, `og:description`, `og:url` and `og:image`, says missing its requirements "may risk the link to be not previewed", and that it may fall back to a smaller preview but this "should not be relied on". It wants the image under 600 KB, at least 300 px wide, 4:1 or narrower, at an absolute URL. It reads the head only within the first 300 KB.
  - [LinkedIn](https://www.linkedin.com/help/linkedin/answer/a521928) lists `og:image` among the tags that "must exist", with `og:title` and `og:description`.
  - So previews in those two may be plain or absent until the platform can supply an image and URL.
- The 300 KB WhatsApp bound is advice in the README ("early in the document"), not enforced.
- The head's end is approximated. A stray `</body>` or `</html>` inside the head isn't noticed, so tags after it still count. `HTMLRewriter` giving up inside a `<template>` in the head would refuse tags that follow it.
- Whitespace references other than `&nbsp;`, `&NonBreakingSpace;`, `&ensp;`, `&emsp;`, `&thinsp;` and numeric ones are not read as blank. This is not a security control.
- Artifacts already published are unchanged.

## Proposals

none
