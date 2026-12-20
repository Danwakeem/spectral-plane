---
task: T-0206
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 04755550e8b916351704924eb6d060403580789e
verdict: pass
---

# T-0206 verification

Reviewed `git diff origin/main..HEAD` (commits `260e70d` contract, `0475555` implementation) in the T-0206 worktree, against the contract and `result.md`.

## What I ran

| Command | Result |
| --- | --- |
| `npm run check` | exit 0 |
| `npm run lint:react` | exit 0 (no `useEffect`, no timers) |
| `npm run build:app` | built; exit 0 (the usual chunk-size warning only) |
| `npx vitest run --project workers workers/api/test/state-limit.test.ts workers/api/test/app-page-state.test.ts` | 2 files, 8 tests passed |
| `npx vitest run --config vitest.browser.config.ts workers/view/browser-test/page-state-react.test.mjs` | 1 test passed (9.3 s) |
| same, `app-comments-react.test.mjs` (comment view store) | 12 passed |
| same, `app-comment-write-react.test.mjs` | 13 passed |
| same, `page-view-react.test.mjs` | 1 passed |
| My own probe of `stateAskCounter` under Node with given times (scratch, `/tmp/spectral-plane/T-0206-review/probe.mts`) | see below |

Probe results:
- 120 asks at t=0: refused at 59,999 ms; allowed at exactly 60,000 ms (an ask leaves the window when it is 60 s old, so the window is the half-open `[t-60000, t]`), and the second ask at 60,000 is allowed too (all 120 left together).
- Straddling burst (60 at 0 ms, 60 at 50,000 ms): refused at 59,999; exactly 60 of 200 allowed at 60,000; refused at 109,999; allowed at 110,000. The window really slides.
- 200,000 asks at random times (bursts and gaps): the worst count of allowed asks in any 60 s window was 120, never more.
- 10,000,000 asks in a tight loop: heap did not grow. The array holds at most `limit` times; refused asks are not counted, so a looping page does not extend its own lockout.

## Acceptance criteria

1. **Pass.** The browser case loops 121 fetches after the page's own load (one ask): 119 answered with 200 and 2 refused with 429 `{"error":{"code":"rate_limited",…}}`, so exactly 120 reached the server path. The refusal is the first line of `answerStateAsk`, before `getSession`/`stateAnswer`, so no request is made for it (code reading; nothing else in the app or server produces `rate_limited` for state, so the 429s come from the counter). The refusal goes through the same `.then` that posts the reply to the frame, so the page's fetch resolves and does not hang.
2. **Pass.** `state-limit.test.ts` shows answers again at 61,000 ms with given times; my probe confirms the boundaries above.
3. **Pass.** The existing `page-state-react` test (Board read on load and on a button, restricted page, write) passes with no existing assertion changed; the three comment-view browser files pass.
4. **Pass.** Counter rules tested in the workers project (cheapest place that runs app library code), one browser case added (adds well under a few seconds); check, lint and build pass.

Bypass: every `speckState` message goes through `acceptStateAsk` then `answerStateAsk`, and the counter is checked first for GET, HEAD and POST alike (they share one count). A malformed ask is dropped by `acceptStateAsk` without any server call (unchanged behaviour). A page reloading itself inside the frame does not reset the count, since it lives in the parent's store. Only the store's own frame window is believed (unchanged).

Docs: the `workers/api/README.md` bullet is accurate, except the nuance in suggestion 1.

## Blocking findings

None.

## Non-blocking suggestions

1. **Scope: the count does not restart on a remount of the same page.** `page-comments.tsx` keeps one module-level store (`held`) for the page last viewed and reuses it when the same page is visited again (page → list → same page, Reload, Restore). So the counter starts again for another page or a full reload, but not when the same page's view is remounted, which scope item 2 asked for ("it starts again when another page is opened or the view is remounted"). It is still per page, not global and not stored; the effect is only that a page that hit the limit stays limited for at most the rest of its 60 s window after the person comes back to it. A normal page never sees it, and no acceptance criterion fails. Either accept this (it is arguably the safer choice) and say "per page, while the app stays open" in the README and result, or create the counter where the frame is attached.
2. `result.md` says the count starts again with "a new view"; see 1.
3. The browser case shows the 429 but does not itself count requests to `/_api/pages/<id>/state`; a `page.on("request")` counter would make "no request for the refused ask" tested rather than read from code. Optional.

## Not verified

- The full workers project and the full browser suite (only the files above).
- Behaviour in a real deployed app (not part of review).

## Note from the executive
Suggestion 1 is accepted as it stands: the count is kept per page while the app stays open, so it does not start again when the same page is opened again without a reload. A looping page can stay refused for up to 60 seconds after the person comes back to it; no acceptance criterion fails. Suggestions 2 and 3 are left as notes.
