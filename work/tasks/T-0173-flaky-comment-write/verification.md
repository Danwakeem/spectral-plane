---
task: T-0173
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 717fd5868e32d4add79f20fa0461b3de91dbde11
verdict: pass
---

# T-0173 verification

One round, risk `standard`. The outcome is "no cause found, nothing changed", which the contract allows (criterion 1, "none found" form). I read the contract before `result.md`. I did not try to reproduce the flake: this session's Chromium is older than CI's and its dev servers are slow (the result already shows that). The only file I changed is this one.

## 1. Scope of the diff

`git diff origin/main...HEAD --stat` shows only the task's own files:

```
 work/tasks/T-0173-flaky-comment-write/contract.md | 29 +++++++++++++
 work/tasks/T-0173-flaky-comment-write/result.md   | 50 +++++++++++++++++++++++
```

No test or product code changed, so criterion 2 does not apply.

## 2. The failed run matches the log

I fetched `gh api repos/Danwakeem/spectral-plane/actions/jobs/154287631528/logs` (697 lines, saved under `$TMPDIR/spectral-plane/T-0173/`). It shows:

- `FAIL workers/view/browser-test/app-comment-write-react.test.mjs > on a phone > has the Page and Comments tabs, …`, 12435 ms. 1 failed and 346 passed across 33 files.
- `TimeoutError: locator.click: Timeout 8000ms exceeded.` The call log has one line, `- waiting for getByRole('button', { name: 'Whole page' })`, with no "resolved to" line. So no element matched at any point in the 8 s.
- The failure is at `app-comment-write-react.test.mjs:564:57`. Lines 562–563 come before it: the `Page` tab click and then the `Comment` click. Both succeeded, because Playwright stops at the first step that fails.

This matches the result's account. One small omission: the result says the failure came "after the `Comment` click that follows the reply", but there is also a `Page` tab click (line 562) between the reply and that click. It changes nothing.

## 3. The ruled-out reasoning, checked against the code

I read the phone case (`app-comment-write-react.test.mjs:498-575`), `workers/api/app/src/lib/comment-view.ts`, the parts of `workers/api/app/src/routes/page-comments.tsx` that use it (loader at lines 31-42, action at 108, the `Comment` button at 354, the hint at 438-447, `framed` at 313), and the frame's pick handlers (`workers/api/src/page-comments-lib.js:378-400`).

- The hint and its "Whole page" button render only while `view.mode === "picking"`, inside `section[aria-label="Your page"]`, which has `max-md:hidden` unless `view.tab === "page"`. `startPick` sets `mode: "picking"` and `tab: "page"` in one `emit` (`comment-view.ts:332`). This is as the result says.
- The `Comment` button is disabled when `mode !== "idle" || replyTo !== null || pending`. `startPick` returns early on those same conditions plus `doc === null || version === null`. The button renders only when `framed` (`page.state === "published" && view.version !== null`), and `setPage` sets `doc` and `version` together. So with the button visible and enabled, `startPick` cannot silently do nothing. Since the click succeeded, picking did start, and something then ended it or hid it before the hint showed, or the click handler did not run.
- Nothing the test does at that step ends picking:
  - `end()` is reached from `cancel`, from a frame `speckPick: "cancel"` (Escape only, `page-comments-lib.js:388`), from a stale `setPage` (the html does not change with a reply) and from `saved`.
  - A frame pick, which would move the view to `composing` and remove the hint, comes only from a real click in the frame while picking (`:390-399`), and the test does not click the frame at that step.
  - A late `settle()` after `replied` (`goTo = number`) calls `choose(n, true)`, which sets `tab: "page"` and sends `speckGo`. It does not touch `mode`, and `go()` in the frame posts no pick.
- On the `setPage(null)` path the result names: because `framed` needs `version !== null`, a failed preview read before the click would have hidden the `Comment` button, and the failure would then have been at line 563, not 564. So that path fits the log only if a loader run finished after the `Comment` click. By then `see(getByText("I will."))` had passed, so the revalidation after the reply had already called `setThreads`. Only another, later loader run could do that. This narrows the result's hypothesis further; it does not contradict it.

I see no concrete cause the worker missed.

## 4. `scripts/work-check lint`

```
work-check: 169 task(s) ok
```

## Findings

None blocking.

## Suggestions

1. If the next occurrence's capture shows `mode` still `idle` after the `Comment` click, look at whether the click landed while React Router was still committing the revalidation that follows the reply. The test currently waits for `"I will."`, which comes from that same loader run, so the chance is low. This is a hunch, not a finding.
2. The result's "what to capture next time" list is good. Of its items, a dump of `[data-hint]`, the `aria-selected` of both tabs, and the `Comment` button's `disabled` at the failing step would settle most of the open hypotheses quickly.
3. The worker's proposal to keep the last good page when a preview read fails, instead of falling to `setPage(null)`, is a reasonable product hardening. It is a separate decision with no evidence tying it to this failure.
