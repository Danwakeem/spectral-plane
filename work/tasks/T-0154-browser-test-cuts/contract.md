---
id: T-0154
title: Browser tests: make the cuts the founder approved in the test audit
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
CI takes about 8 minutes after T-0151; the founder's target is under 7 (2026-12-16). The browser step is now the largest part (about 4.5 minutes). Make cuts C2 to C7 of the test audit, `docs/research/R-0023-test-cost.md` section 3 (read it in `/home/user/spectral-plane/.worktrees/T-0150/` until it merges), which the founder approved: "All as proposed, but keep a tablet size for sideways scroll". Tests only; no product code changes.

## Scope
- **C2** `no-sideways-scroll-react`: three combinations, not six: 390 wide dark Arcade, 820 wide light Normal, 1180 wide light Normal (the tablet size stays, by the founder's word).
- **C3** `comments`: "gives each revision its stated answer" and "finds a part again by its layers" run in the proxy shape only; every other comments test still runs in both shapes.
- **C4** Delete `profile-picture` and `favicon-policy` browser files. Move `app-design`'s check that the server-rendered home page and the "key shown once" page do not scroll sideways at 390 into `no-sideways-scroll-react`, then delete the rest of `app-design`. Fold `look` and `charts` into one file with one page in each scheme. `sizing` keeps only the no-loop test, in one shape.
- **C5** `pins-react`: drop "archived page leaves and returns", "puts the pin back when the write fails" and "strip in a folder"; keep the rest, including the sideways-scroll-inside-the-strip test and T-0145's shift test.
- **C6** Delete `stack-port-taken.test.mjs`; the T-0138 fix stays in `stack.mjs`.
- **C7** Remove the screenshot test of `google-sign-in` ("looks right, light and dark, at 390 and 1280"); the "fits a phone, light and dark" tests in `comments` and `pins` run in one scheme.
- **Before deleting anything**, for each test or file removed, name in `result.md` what it protected and where that is still covered (the audit's "Still covered by" column; verify each named file and test exists and really covers it — the audit was checked once but files have changed since: T-0145, T-0147, T-0148, T-0151, T-0153 merged or are merging). **Do not cut a test that is the only cover of one of the three boundaries (publish keys, take-down, what the public viewer serves) or of sign-in and sessions;** if a named cut turns out to be such a cover, keep it and say so.
- Titles in the audit may have drifted; match by meaning and list any you could not find.
- Update any doc or script that names a deleted file (`AGENTS.md` is not to be edited: propose the change in `result.md`; check `package.json`, `vitest.browser.config.ts`, `workers/view/README.md`, `workers/api/DESIGN.md`).
- Out of scope: the smoke tests (done in T-0151), workers and view projects, adding tests.

## Acceptance criteria
1. Each cut above is made or its exception explained; `result.md` has the table of what each removed test protected and what still covers it.
2. `npm run build:app` then `npm run test:browser` passes in full; `result.md` gives the browser project's file count, test count and wall time before and after on this machine (same conditions as far as possible; say the load).
3. `npm run check`, `npm run lint:react`, `scripts/work-check lint` pass.
4. No product file changed (`git diff --stat` shows only `workers/view/browser-test/`, docs that named a deleted file, and the task's files).

## Budget / stopping condition
About 60 tool steps.
Review rounds: 1
