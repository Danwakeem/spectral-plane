---
id: T-0186
title: The page view's version is a badge like Private; badges are square in Arcade
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
Founder, 2026-12-20, looking at the page view's toolbar ("Private" is a pill badge, "version 1" beside it is plain text): "For visual consistency I think we should make the version a tag like private and in arcade mode it should be boxy".

AP-017: appearance gets no automated test.

## Scope
- `workers/api/app/src/routes/page-comments.tsx`, the toolbar (about line 432): "version N" (with " · archived" or " · removed" where it has it now) is drawn with the same `Badge` and variant as the visibility badge beside it. It stays hidden on a phone exactly as now (`max-md:sr-only` or the equivalent: still read out, not drawn).
- `workers/api/app/src/app.css`, the Arcade block: every badge (`[data-slot="badge"]`) has Arcade's square corners (the theme's `--radius`), not a pill. This applies to all badges in Arcade (the visibility badge, thread numbers, Resolved, the Sharing dialog's), since Arcade is square everywhere else. Normal theme unchanged.
- Out: the thread cards' "on version N" text, any wording, any other toolbar change. Another worker is changing the frame area of `page-comments.tsx` (the `writing ? … : <iframe>` block): do not touch it.

## Acceptance criteria
1. Normal theme: the toolbar shows the version as a badge that matches "Private"/"Public" in shape and size.
2. Arcade, light and dark: badges are square-cornered; the version badge and the visibility badge match.
3. Phone width: the toolbar is as before (the version is not drawn; nothing scrolls sideways).
4. The result describes criteria 1 to 3 from a real render (a Playwright scratch script against the built app, or the browser test stack), with screenshots saved under `$TMPDIR/spectral-plane/T-0186/` and described; no new automated test.
5. `npm run lint:react` and the app's type-check pass. The app is rebuilt (`npm run build:app`) after the last source change, THEN `workers/view/browser-test/page-view-react.test.mjs`, `app-comments-react.test.mjs` and `no-sideways-scroll-react.test.mjs` are run and pass (any test that finds the version by its text is updated only if it breaks).

## Budget / stopping condition
About 40 tool steps.
Review rounds: 0
