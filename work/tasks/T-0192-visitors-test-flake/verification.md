---
task: T-0192
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 8e20f79cfe9ea276d5d63caca10318dba25955a4
verdict: pass-with-notes
---

# T-0192 independent review

Worktree `.worktrees/T-0192`, head `09b7145` on `origin/main` `57f17ca`. `node_modules/@spectral/{api,core,view}` point into this worktree. `npm run build:app` passed. The only code change is `workers/view/browser-test/visitors-react.test.mjs`. Load came from 8 or 12 `yes > /dev/null` processes on 4 cores (started and killed by pid in `runs.sh`), on top of other agents' suites in the container. Every command was `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/visitors-react.test.mjs`. The tree was left clean after each temporary `git checkout origin/main -- <file>`.

## What I ran

| Series | Version | Load | Result |
| --- | --- | --- | --- |
| old | origin/main | 8 yes, load avg ~10–12 | 0/5 passed (1–3 of 4 cases failed each run) |
| old2 | origin/main | 12 yes, load avg ~20 | 0/6 passed |
| old3 (calibration) | origin/main | 8 yes, load avg ~10 | 0/3 passed |
| fixed3 | HEAD | 8 yes, same window as old3, load avg 10 → 18 | **10/10 passed in a row** |
| fixedv | HEAD | 8 yes, load avg ~2–10 | 4/4 passed |
| fixed, fixed2 | HEAD | 8 yes, plus heavy load from other agents' suites (avg ~22, wall 90–140 s a run) | 6/10 and 9/10 passed |
| alone | HEAD / origin/main | no load of mine | 2/2 passed (23.3 s, 24.7 s) / 1/1 passed (26.0 s) |

Every failure of the old version (14 runs) was `expect.poll() function didn't resolve in time` at an old bare `expect.poll(...)`: lines 141, 157, 164, 172 and 197, which are all poll sites in the old file.

All 8 failures of the fixed version, in the fixed and fixed2 series, were `TestTimeoutError: Test timed out in 30000ms`, always in cases 2 and 3 together. None was a poll or locator timeout. Those series ran at about twice the load of the old baseline, and the file took 4–5× its normal wall time.

## Cause

I confirm the worker's finding. The menu, mark and "Make public…" actions close the dialog when clicked and send the write through the router action. The D1 write therefore lands one request after the click, and under load that takes more than vitest's 1 s default `expect.poll` timeout. It is not a product race: `visitorsCanChange` on the card comes from the loader after the action, and is not optimistic.

**The menu-item failure the executive saw is a follow-on, not a second cause.** On main, line 152 is `await expect.poll(() => column(id)).toBeNull()`, right after `mark.click()` stops visitors. If that 1 s poll fails, case 2 aborts before lines 154–157, which turn visitors back on. The stop still lands, so the page is left with visitors off. Case 3 starts at line 163 with `click()` on `menuitem "Stop visitors changing data"`, but the menu now offers "Let visitors change data…". The click waits out the page's 10 s default timeout, which is exactly `locator.click: Timeout 10000ms exceeded`. I did not hit the line-152 variant itself in 14 old runs. Every other poll site did fail in the same way, and the change routes line 152 (now 154) through `settle` like the rest.

## Criteria

1. **Cause named with evidence: met.** It reproduces on main under load, at the lines given above.
2. **10 in a row under the load that made it fail: met.** fixed3 passed 10/10 in the same window and at the same load where old3 failed 3/3.
3. **Alone, no slower: met.** 23–25 s with the change against 26 s without. A passing poll returns as soon as its value matches.
4. **Build, file alone, whole suite: build and the file alone checked here.** I did not rerun the whole browser suite. The worker reports 349 passed and 3 skipped.

No assertion was weakened. All 8 bare `expect.poll` calls now go through `settle`, with the same reader and the same matcher (`toBe("on")`, `toBeNull()`, `toBe("off")`). Only the timeout changed, to the 10 s that `count` already used. Nothing is skipped.

## Blockers

None.

## Suggestions

- At a heavier load (avg ~22 on 4 cores, runs 4–5× slower) cases 2 and 3 can still exceed the browser config's 30 s `testTimeout`. Case 3 then fails too, either from the same overload or because a timed-out case 2 keeps driving the shared page. That is a separate, load-level limit, well beyond what made main fail. It is not a reason to change this task; note it if whole-suite runs in a crowded container keep failing.
- The worker's result says it ran `git stash` in the worktree during a series. The voided series was redone, so the result stands. The AGENTS environment note forbids bare `git stash`, so this is worth a lesson entry.

## Note from the executive

Main moved (#246 to #252) after the review, so the task's commits were replayed onto `origin/main` at `4704dec` with no conflict. The reviewed commit `09b7145` is `8e20f79cfe9ea276d5d63caca10318dba25955a4` here, and `reviewed_head` names it. Re-run on the replayed tree: `npm run build:app`, then the browser file `visitors-react` (4 tests, all pass).
