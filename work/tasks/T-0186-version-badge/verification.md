---
task: T-0186
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 7d50a232ae059a4b0c8d48434489809ea410c9ab
verdict: pass
---

# T-0186 independent review

## What I ran (in `.worktrees/T-0186`)

- `ls -la node_modules/@spectral`: `api`, `core`, `view` are symlinks into `/home/user/spectral-plane/.worktrees/T-0186/…` (this worktree, not the main checkout).
- `git diff origin/main...HEAD`: 4 files; product code is 1 line in `workers/api/app/src/app.css` (the Arcade block) and the toolbar's version `<span>` → `<Badge>` in `workers/api/app/src/routes/page-comments.tsx` (2 lines changed). The frame block is untouched. No `useEffect`/`useLayoutEffect`, no timers, no lint or type suppressions in the diff.
- `npm run build:app` (built), then a scratch Playwright script on the browser-test stack (`$TMPDIR/spectral-plane/T-0186/review/shots.mjs`): one private page, two threads, #2 resolved; rendered Normal light/dark and Arcade light/dark at 1280×800, Normal and Arcade at 390×844; measured every `[data-slot=badge]` and saved 13 screenshots under `$TMPDIR/spectral-plane/T-0186/review/`, which I viewed.
- `npm run lint:react`: exit 0, no warnings.
- `npm run check` (both `tsc` projects): exit 0.
- `npx vitest run --config vitest.browser.config.ts …page-view-react… …app-comments-react… …no-sideways-scroll-react…` (after the build): 3 files, 35 tests passed. No port collision.

## Criteria

1. **Met.** `normal-light-toolbar.png`: "Private" (lock icon) and "version 1" are both outline pills side by side, same height and text size; measured 73×22 and 67×22, both `border-radius` full, 12px, same border colour. Normal dark the same. The variant follows `VisibilityBadge` (outline when private, secondary when public, for the manager); a non-manager gets outline, like the role badge.
2. **Met.** `arcade-light-toolbar.png`, `arcade-dark-toolbar.png`: both badges square-cornered (2px = `--radius`), identical outline style and height. In the comments panel (`arcade-light-comments.png`, `arcade-dark-comments.png`) "#1", "#2" and "Resolved" are square too and clearly legible in both modes. Normal theme badges stay pills.
3. **Met.** `phone-normal.png`, `phone-arcade.png`: toolbar is back arrow, title, Private, More; Comment and Comments (1) on the second row; the version is not drawn (1×1, sr-only, text still in the DOM); `scrollWidth` not greater than the window.
4. **Met.** `result.md` gives measurements and screenshot names for 1–3 from a real render; no new automated test in the diff. (Its screenshots are not in the repo, as the contract places them under `$TMPDIR`; my own render agrees with its numbers: 67×22 vs 73×22, 2px in Arcade, 1×1 on the phone.)
5. **Met.** Lint and type-check pass; the three browser test files pass after a fresh build (35/35). No test needed updating.

## Blocking findings

None.

## Suggestions

- S1. Not rendered by me or the worker: a public page (secondary variant on both badges), the " · archived"/" · removed" suffix in a badge, and the Sharing dialog's badges in Arcade. All follow from the same code and CSS rule; no reason to expect a difference.

## Note from the executive (2026-12-20)
The review was of commit 486a4c36d3d4c085fcb2174b3770a4a36299284f. Main moved while it ran (#237, a record-only change under `work/tasks/T-0182-agents-md-invite-exception/`), so the two reviewed commits were replayed onto main as 7d50a232ae059a4b0c8d48434489809ea410c9ab. Apart from that task's two record files, the tree is the reviewed one (`git diff 486a4c3 7d50a232ae059a4b0c8d48434489809ea410c9ab` shows only those files). `reviewed_head` now names the replayed commit.
