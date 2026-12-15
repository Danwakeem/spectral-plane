---
id: T-0117
title: The planet icon does not show on a published page
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-009, AP-017]
risk: boundary
---

## Objective
T-0112 made `https://speck.page/favicon.ico` and `/favicon.svg` serve the planet (both answer 200 in production), but the founder reported on 2026-12-15 that a published page's tab still shows no icon. The executive's reading of production, not yet tried in a browser: a page is served with `img-src data: blob: https://speck.page/_sdk/ https://speck.page/i/` (`workers/view/src/header-constants.ts`), and a browser applies the document's `img-src` to its favicon request, so the icon is refused by our own policy. T-0112 could not see this because headless Chromium does not fetch favicons.

Make the planet show in the tab of a published page, with the smallest possible change to what the viewer's policy allows, and prove it in a browser.

Read first: `AGENTS.md`; `workers/view/README.md`; `workers/view/src/header-constants.ts` and `index.ts`; T-0112's `result.md` and `verification.md` (`work/tasks/T-0112-link-preview/`); FDN-028's comment on the header set.

## Scope
- First reproduce: show in a real browser run (headed or new-headless Chromium with a flag that makes it fetch the icon, or a page that the test drives to request the icon the way a tab does, for example a CSP violation report listener plus a programmatic check with the same policy semantics) that the icon is refused today and by which directive. If the cause is something else, fix that instead and say so. If you cannot make any browser here show the refusal or the fix, stop and report what you tried.
- The fix, if the reading is right: add exactly the two fixed addresses `{origin}/favicon.ico` and `{origin}/favicon.svg` to the page policy's `img-src` (exact paths, no prefix that matches anything else), for page answers. Nothing else in the header set changes, on any answer. Pages are never rewritten to add a `<link rel="icon">`: no byte of a page changes.
- Check what the change lets a hostile page do that it could not before (load our two static icons as images: say what that reveals, if anything) and that it opens nothing else: paths under `/favicon.ico/…`, query strings, redirects, other hosts.
- Tests in `workers/view/test/` for the exact policy string on page answers and that other answers are unchanged; a browser test in `workers/view/browser-test/` that a page can load the icon and still cannot load `/a/…`, another site's image, or any other same-origin path as an image. The smoke (`scripts/smoke`) checks the page policy's new exact value if it checks the old one, with a failing case in the smoke harness.
- `workers/view/README.md` and the FDN-028 comment: the header set as it now is.
- Out of scope: the app host (`app.speck.page`, T-0113), `workers/api`, `infra/`, governance files.

## Threat model
This changes the security header set of the public viewer, which serves untrusted, agent-written pages. A wrong source expression (a prefix instead of an exact path, `'self'`, a scheme) would let a page load or probe things it cannot today. The change must be the two exact addresses only, and the tests must fail on anything wider.

## Acceptance criteria
1. In a browser, a published page loads the planet icon with no policy violation, tested or shown reproducibly.
2. The page policy differs from today's by exactly the two addresses in `img-src`; every other answer's headers are byte-for-byte unchanged, tested.
3. A page still cannot load any other same-origin path or other-site image, tested in a browser.
4. Take-down behaviour is unchanged (a taken-down page answers exactly as before).
5. The type-check, `npx vitest run --project view`, `--project smoke`, `npm run test:browser`, `bash scripts/deploy-guard.test.sh` and `scripts/work-check lint` pass.
6. `result.md` gives the founder one step: open a page in a private window and see the planet in the tab.

## Budget / stopping condition
About 100 tool steps. Stop and report if the icon is refused for a reason that needs a wider change than two exact addresses, or if a page would have to be rewritten.
Review rounds: 2
