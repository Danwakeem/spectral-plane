---
task: T-0179
author: worker
---

## Summary
A signed-in person with no chosen display name whose sign-in name passes the display-name rules (`displayNameOf`) is no longer asked for a name when they open an invite. The offer says "People with access to this page will see you as NAME. You can change it in your profile.", and Accept saves that name and accepts the invite in one press. The name is saved only after the invite batch accepts, so an unusable, own, already-held or public link saves nothing. The name step remains only for a person whose sign-in name the rules refuse, and its text field is now styled like the app's.

## What changed (files)
- `packages/core/src/capabilities.ts`: `InviteView` offer gets `takesName`; `readInvite` sets `needsName` only when there is no chosen name and the sign-in name is refused; `acceptInvite` answers `needs_name` only for that case, and otherwise calls `store.setDisplayName` after `store.acceptInvite` returned a page (outcome `accepted`). The rule stays in the capability.
- `workers/api/src/app.ts`: the offer page shows the one sentence when `takesName` is set; the name step's label is `for="name"` with the input `id="name"` (label above the field).
- `workers/api/src/app-style.ts`: `label` and `input[type=text]` rules matching `input.tsx` (2.25rem, 1px `--input` border, `--radius-md`, 0.75rem padding, full width, 3px ring on focus, dark background at 30%, 14px from 48rem up), light and dark. No script.
- `workers/api/README.md`: the invite bullets say this.
- `workers/api/test/page-invites.test.ts`: new tests (below), and the changed ones.
- `workers/view/browser-test/page-invites-react.test.mjs`: the main-path test no longer expects the name step.
- `name-step-phone-light.png`, `name-step-desktop-dark.png` in this folder (criterion 6).

## Tests changed, and why
- `page-invites.test.ts`: the T-0176 tests "with no display name, a name comes first…", "an Accept posted by a person with no display name asks for the name…" and the decline/dead-link test used `person("Gus", false)` (sign-in name "Gus"); they now use `person("Admin", false)`, whose sign-in name is reserved, so they still exercise the name step. Their assertions are unchanged.
- `page-invites-react.test.mjs` (browser): the guest signs in as `gus-guest`, which is a valid name, so the test now expects the offer with "People with access to this page will see you as gus-guest." instead of the name step, and the owner's list shows `gus-guest` instead of `Gus`.

## New tests (criteria 1 to 5)
- Valid sign-in name, no display name: offer with Accept, no name field, the sentence; Accept redirects, grant exists, owner's Sharing list shows the name (1, 2).
- A chosen display name is unchanged by Accept and the page has no sentence (3).
- Dead link, the maker's own link, an already-held page and a public page: no display name saved (5).
- The refused-name person ("Admin") still gets the name step and it works as before (4; the T-0176 tests above).
- Not separately tested: too-long or refused-character sign-in names (same `displayNameOf` branch as the reserved name); trim/collapse of the sign-in name (provider names cannot contain a double space in the test sign-in, GitHub login rules).

## Checks run (in this order, after the last change)
1. `npm run build:app`: built.
2. `npx vitest run --project workers`: 58 files, 1517 tests passed.
3. `npx vitest run --config vitest.browser.config.ts`: 34 files passed; 348 passed, 3 skipped, 0 failed (the phone case of `app-comment-write-react` passed here).
Before that, `npx vitest run --project workers workers/api/test/page-invites.test.ts`: 32 passed. A first full browser run failed only `page-invites-react` (fixed above).
Criterion 6: a Playwright Chromium render of the real `STYLE` with the name step's markup (light at 390 px, dark at 1000 px), field computed style 36px high, 1px border, 8px radius, 12px padding, focus ring visible. `scripts/work-check lint` is run before the commit (see the report).

## Not checked
- The screenshots are of the step's markup copied into a page with the real stylesheet, not of the deployed Worker (no local dev server run). The two screenshots are phone-light and desktop-dark; phone-dark and desktop-light were not rendered (same rules, `prefers-color-scheme`).
- Not run: `npm run lint:react` (no React code changed), smoke project (no smoke step touched).
- Concurrency: the name is saved after the accept batch, not in it; if saving failed after accepting, the person would hold the grant with no display name, and the owner's list would show whatever the store shows for such a person (as before T-0176). Not made atomic: no migration or store change was in scope.

## Notes for the reviewer
- Environment trap: the worktree has no `node_modules`, so `@spectral/core` resolved to the main checkout and a stale Vitest cache in the worktree kept serving main's code. I added symlinks `node_modules/@spectral/*` pointing into the worktree and cleared its `node_modules/.vite*` caches (all ignored by git). Results above are from the worktree's own code.
- `Session.name` is unchanged; no migration.
