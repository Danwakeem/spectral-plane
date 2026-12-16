---
task: T-0147
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: a7c91dc64ef263c7ea2391d4884aa5dd103ec7aa
verdict: pass-with-notes
---

# T-0147 verification

One review round. The full review was done on 4ee6833 (branch `t-0147`, base e8921af). The final commit, a7c91dc, is the same work rebuilt as one commit on main 2673382 (branch `t-0147-final`).

Checks on a7c91dc:
- `git diff origin/main HEAD --stat` shows only the two browser test files and the task's `contract.md` and `result.md`.
- Against 4ee6833, `pins-react.test.mjs` and `stay-signed-in.test.mjs` are identical.
- The only addition is the section "After review: the product claim, corrected (executive)" at the end of `result.md`. It states what this review found.
- `npm run build:app` exits 0, and the two files pass 21 of 21.

I changed no tracked file; this file is the only change in the worktree. The reproduction and probe copies of the tests were temporary, uncommitted and deleted. No test or check called a Cloudflare service.

## The causes, checked independently

Each test file got one temporary Playwright `route` delay:
- `/app.css` of the waiting page, held 1500 ms in `hold()`;
- every `POST /_api/pages/pin`, held 400 ms on the main context and on the phone context.

| Tests | Result with the delays |
| --- | --- |
| Base (unfixed) | 15 failed, 6 passed |
| Fixed | 21 of 21 passed |

The base failures showed the CI numbers:
- `{ x: 8, y: 50, width: 374 }` at phone size, and `{ x: 8, y: 50, width: 1264 }` at wide size: the browser's default 8 px body margin;
- `185` for the first nav link;
- `expected 1 to be +0`;
- `expected 13 to be 10`;
- `['Gamma','Alpha','Beta']` instead of `['Gamma','Delta']`;
- 8 s waits in the archived test and the phone test.

- **stay-signed-in.** The waiting page was measured before its stylesheet applied. `waitForLoadState("load")` runs after the new document is seen, so it waits for that document's load event, which comes after the stylesheet in its head.
- **pins-react.** Pin and unpin writes that were still unanswered leaked into the next test: a `page.goto`, or another context on the same account, ran before they landed.

## Product, as a person would see it

- **The unstyled skeleton: no product bug.** A person never sees the skeleton unstyled, because its stylesheet is a link in `<head>` and blocks painting:
  - the waiting page: `workers/api/src/app.ts:90`;
  - the React shell: `workers/api/src/app-react.ts:121-125`.
- **A pin is lost only on a reload or closed tab.** The pin write is a plain `fetch` with no abort signal (`workers/api/app/src/lib/api.ts:208`), so moving to another screen inside the app does not cancel it. My probe test checked each case:

  | After the pin, at once… | Result |
  | --- | --- |
  | Open "Access" in the app | Write answered, pin kept |
  | Reload, request already sent, answer slow | Pin kept |
  | Reload, request still held in the browser | Pin lost |

- **A glitch, not fixed here; `result.md` now records it.** If a person pins or unpins and then at once opens a folder or searches:
  - `Screen` is keyed by place (`routes/pages.tsx:216`), so it remounts and drops `chosen`;
  - the strip shows the old pins until the write is answered.

  Probe, with the write held 2.5 s:
  1. Pin Beta, then open Work: 0 Beta tiles inside the folder; the tile came back after the write.
  2. Unpin Beta, then open Work: the Beta tile was back until the write.

  Nothing is lost and it corrects itself.
- **Overlapping list reads after quick unpins do not bring tiles back.** During three quick unpins the number of tiles seen was 2, 1, 0.

## Criteria

1. **The causes of the five failures are named with evidence: pass.** They were reproduced independently, as above.
2. **The tests pass under the load that reproduced the failures: pass.**
   - Fixed tests with the delays: 21 of 21.
   - The real files, three runs while other suites loaded the machine (load average 8 to 10): 21/21 each, on 4ee6833.
   - On a7c91dc: 21/21.
3. **No timeout raised, no retry, no assertion removed or weakened: pass.**
   - Only the hand-written read-wait in the "many" loop was replaced, by `settled`. The 503 test is unchanged.
   - The suite's 3 skipped tests are the `describe.runIf(T0105_SHOTS / T0097_SHOTS / T0098_SHOTS)` screenshot blocks in `comments.test.mjs:1065, 1093, 1127`. They were skipped before this change (CI log: "45 tests | 3 skipped").
4. **Checks: pass.**

   | Check | On 4ee6833 | On a7c91dc |
   | --- | --- | --- |
   | `npm run build:app` | exit 0 | exit 0 |
   | `npm run lint:react` | exit 0 | not rerun |
   | `npm run check` | exit 0 | not rerun |
   | `scripts/work-check lint` | 139 tasks ok | 141 tasks ok |
   | The two browser test files | 21/21 | 21/21 |

   The full `npm run test:browser` is left to CI.

## Findings

None blocking.

## Suggestions

1. **Make `settled` reveal the glitch rather than skip past it.** `settled` at `pins-react.test.mjs:233` waits for the very write whose delay would show the folder glitch. The follow-up named in `result.md` should keep the pending pins above the keyed `Screen` and add a test that opens the folder without waiting.
2. **Match only a read that starts after the write is answered.** `settled`'s read listener accepts any `GET /_api/pages`, including one already in flight. It still cures the leak, because the write itself is awaited.
3. **The order of quick repeated writes is not guaranteed.** A quick pin then unpin of the same page can reach the server in either order over parallel connections. This is an edge case; note it only.
