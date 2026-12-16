---
id: T-0127
title: Clear the open review notes that are documentation and tests only
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017]
risk: standard
---

## Objective
The founder, 2026-12-16: "Can we also swarm sub agents on low hanging fruit in the back log to start clearing things out?" Reviews of recent tasks left suggestions that change no product behaviour. Clear them in one change. No file under `src/` changes except a comment; if a note turns out to need a behaviour change, leave it and say so in `result.md`.

## Scope
Read each note in the task's `verification.md` (under "Suggestions"), then do it:
- **T-0125:** S1 (the stale planet sentence at the end of the hop bullet in `workers/api/README.md`), S2 (`workers/api/test/app-react.test.ts`: the `<style` check case-insensitive again, and pin the style's content to `SKELETON_CSS`).
- **T-0123:** S1 (a workerd test for the clause in `renewed` that leaves alone an answer that already sets the session cookie: prove it fails with the clause removed, then restore), S3 (`workers/api/test/allow.test.ts`: make the page-after-sign-in assertion as strong as it was before T-0123, against the current page).
- **T-0124:** suggestion 1 (a "Rollback floor" line in `workers/api/README.md`, like the one for accounts: rolling the API back past T-0124 by hand would serve restricted pages again at their links), suggestion 7 (the README says a page made public is photographed "in the nightly catch-up"; the ten-minute job takes it too).
- **T-0119:** the misleading comment in `workers/view/browser-test/app-comments-react.test.mjs` (near line 464), and the README's "Not found" wording.
- **T-0121:** the README line on early picks.
- **Stale `/keys` wording:** `README.md` (near lines 154 and 330) and `infra/MANUAL.md` (near line 73, also "/next/pages"): the screens are `/access` and `/pages` now. `infra/MANUAL.md` is documentation; change only those words.
- Nothing else. Do not touch governance files, `infra/*.tf`, or any product source.

## Acceptance criteria
1. Each note above is done, or listed in `result.md` with the reason it was left.
2. The new and changed tests fail when the thing they guard is broken (say how you checked) and pass otherwise.
3. `npm run check`, `npx vitest run --project workers`, `npm run test:browser`, `shellcheck scripts/*` and `scripts/work-check lint` pass.
4. `result.md` lists what was changed, note by note.

## Budget / stopping condition
About 100 tool steps. Stop and report if a note needs product behaviour to change.
Review rounds: 1
