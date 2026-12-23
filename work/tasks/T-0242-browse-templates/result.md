---
task: T-0242
author: worker
---

# T-0242 result

## Summary

The Browse screen lists ten templates: the board and the nine page templates, grouped under four categories, with category filters and a search box. Code commits: `5b23e6a`, then the card previews.

- `packages/core/src/templates/pages.ts`: each page template's own `example`, rendered by `renderPageTemplate` (no copied HTML), with a one-line description, a category and, for `rsvp`, a note on what answers need.
- `templates/index.ts`, `capabilities.ts`: `Template` gains `category`, `pageTitle` and `note`; `listTemplates` returns `category` and `note`; a copy is titled `pageTitle` (the example's title, such as "Mara's 30th birthday"). No new capability, route or migration, and no change to the copy flow's authorization.
- `workers/api/app/src/routes/browse.tsx`: category headings and filters, search (derived during render), a drawn preview in each card's picture area (`app/src/components/template-preview.tsx`, keyed by template id; an icon for a template with none), a shorter picture area on a phone, and the note in the copy dialog.
- `workers/api/README.md` and two header comments.

## Acceptance criteria

| # | How met | Evidence |
| --- | --- | --- |
| 1 | Ten cards, each with title and one line (the board keeps its longer description) | workers list test; browser test; screenshots |
| 2 | Ordinary copy, owned by the person, html equal to the renderer's | workers test copies all nine; all nine were also copied publicly in Chromium at 390 px and 1280 px and looked at (temporary script, not committed) |
| 3 | Public with visitors' changes on takes an answer; private or off refuses it and says why | workers test (slots and writes); browser test (a visitor answers; a private copy in the app shows the view-only words) |
| 4 | Copies go through `htmlBytesOf` and the same limits (path unchanged) | workers: each of the nine copies answers 200; existing limit tests |
| 5 | Board unchanged apart from its category | existing board tests pass unmodified, except the list's expected shape |
| 6 | Rules in workers, one browser test extended, lint | see below |
| 7, 8, 9 | Headings and their templates; a filter shows only its own; search and the empty line | browser test |
| 10 | Browser test types a search and copies the result; workers test covers `category` | the RSVP is searched for, then copied |
| 11 | Ten drawn previews, app colour tokens only, `aria-hidden`, nothing loaded | looked at in Chromium at 390 px and 1280 px, light and dark, and at 1280 px in the dark arcade theme; no automated test (appearance) |

## How to verify

```bash
npm run build:app
npm run check && npm run lint:react && scripts/deploy-guard
npx vitest run --project workers
npx vitest run --config vitest.browser.config.ts browse-react no-sideways
```

At hand-over: check, lint:react and deploy-guard pass; workers 1796/1796 (70 files); browser `browse-react` 5/5 and `no-sideways-scroll` 24/24 (which does not visit Browse). Workers were last run before the previews, which change only the app. The added browser test takes about 1.7 s.

## Limitations and follow-ups

- `origin/main` has moved since the branch point (T-0238, request limits). The executive rebases before review (with T-0243, which changes the comparison template's markup); the tests above ran without those commits.
- The category words are listed twice, in core's `TemplateCategory` and in the screen's order (the app does not import core). The type check does not tie them together; the workers test fixes each template's category and the browser test the headings.
- The dates in the examples are fixed (spring 2027) and will read as past after that.
- No search or category is kept in the address: going back to Browse starts at "All".

## Proposals

none
