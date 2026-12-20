---
task: T-0184
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 7818bae3c49ea31d8259633fc5a3a5bccee89362
verdict: pass-with-notes
---

# T-0184 independent review

## What I ran (worktree `.worktrees/T-0184`, head `77a82c1`)

`node_modules/@spectral/{api,core,view}` are symlinks into `.worktrees/T-0184/…`, so every run below exercised this worktree's code.

| Step | Result |
| --- | --- |
| `npm run lint:react` | pass (0 warnings, `--no-inline-config`) |
| `npm run check` | pass |
| `npx vitest run --project workers` | 58 files, 1518 tests passed |
| `npm run build:app` (no source change after it) | pass |
| browser: `page-invites-react`, `access-account-react`, `bulk-react` | 3 files, 26 tests passed |
| browser: whole suite (`vitest.browser.config.ts`) | 35 files: 34 passed, 1 failed; 352 tests: 347 passed, 3 skipped, 2 failed (both in `visitors-react`) |
| browser: `visitors-react` alone, rerun twice | 4/4 passed both times |

The two `visitors-react` failures (a `expect.poll` on the D1 column after pressing the page's visitors mark timing out, then the next test finding the menu item in the wrong state) happened only in the full run, with other workers' browser suites running at the same time, and passed twice in isolation. That test does not touch the Sharing item, `SharingDialog` or the list's new action branch, which returns early only for `remove-person` / `revoke-invite`. I judge it load flakiness, not a regression.

Diff scan: no `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `setTimeout`, `setInterval`, lint suppression, storage or `history.` use in the added lines.

## Acceptance criteria

1. **Met.** `page-card.tsx`: "Sharing…" is now a `DropdownMenuItem onSelect={() => onShare(page)}`; `pages.tsx` `openSharing` navigates with `{ search }` only (same path), starting from the current `useSearchParams` and adding `sharing`. Browser test asserts path `/pages` and `q=Plan` kept while the dialog is shown. The folder and `tab` params are kept the same way (the whole param set is copied).
2. **Met.** Make-link uses the unchanged `makeInvite` in `sharing.tsx` and revalidates. The test shows live invites going 1 → 2. Remove and revoke: `SharingDialog`'s `useFetcher` submits to the route it renders in, now the list, whose action handles both intents through the shared `sharingChange` helper. A fetcher submission revalidates the list loader, which reads access again. Remove/revoke from the list are not browser-tested. That matches the contract, which asks for the main path only. The code path is the same helper the page view uses.
3. **Met.** `closeSharing` deletes only `sharing` and navigates with `replace` and `preventScrollReset`. `Screen` is keyed by place and search only, so ticks, the local Published/Archived tab and other state stay. The test checks that Escape returns to exactly `/pages?q=Plan`. After reopening, no "Invite link" textbox is shown and the DOM does not contain the secret. The dialog is unmounted when closed, so its state is dropped.
4. **Met.** The condition is still `page.state === "published"` inside the own-pages `PageCard` menu. Shared-with-me tiles and the pinned strip do not render that menu.
5. **Met (by inspection).** `SharingDialog` is unchanged and gets the same `PageData`, so a public page shows `PUBLIC_SENTENCE`. This is not tested on the list.
6. **Met.** One segment in `page-invites-react.test.mjs`: menu → Sharing… → dialog shown, path unchanged, link made, closed. One width, one scheme.
7. **Met**, with the `visitors-react` flake noted above. The worker's result reports the order: lint, check, workers, build, then the full browser suite.

FDN-087: `sharing.tsx` is untouched. The link stays in its `useState`. The list loader returns `{ pageId, access }` only, read through `getAccess`, which returns people and invites and no link. The address holds only the page id. The loader calls `getAccess` only for an id found among the person's own published pages (`listed.pages`). The server still authorizes it either way. The page view's `?sharing=1`, loader and action keep their behaviour. The action's two branches moved into `sharingChange` with the same wording. `page-invites-react` still covers that path and passes.

## Blocking findings

None.

## Suggestions

- S1. `?sharing=<id>` naming a page that is not the person's own, or is not published, opens nothing and leaves the parameter in the address until the next navigation. This is harmless. It could be dropped from the address, or ignored silently as now.
- S2. Remove and revoke from the list's dialog have no browser test. One extra step in the existing segment (revoke the link just made, see 2 → 1) would cover the new action branch for little time. Optional per AP-017.
- S3. Closing unmounts `SharingDialog` (`sharingPage !== undefined && …`), so the close animation does not play, unlike the page view, which keeps the dialog mounted with `access` null. This is cosmetic only.
- S4. In `pages.tsx` the action reads `const intent = form.get("intent")`, but the later branches still call `form.get("intent")` again. A small tidy-up.
- S5. `visitors-react` timed out once under a loaded full run (`expect.poll` at line 152). It may be worth watching for flakiness.

## Note from the executive (2026-12-20)
The review was of commit 77a82c1028251e583e894e92953a5b80a72c95bf. Main moved while it ran (#237, record only, and #238, T-0186: the toolbar's version badge and one Arcade CSS rule), so the two reviewed commits were replayed onto main as 7818bae3c49ea31d8259633fc5a3a5bccee89362. `git diff 77a82c1 7818bae3c49ea31d8259633fc5a3a5bccee89362` shows only those two changes from main: T-0182's and T-0186's record files, one line of `app.css` and the version badge in `page-comments.tsx`. On the replayed tree I ran `npm run lint:react`, `npm run check`, `npm run build:app`, then the browser files `page-invites-react`, `page-view-react` and `visitors-react`: 3 files, 6 tests passed. `reviewed_head` now names the replayed commit.
