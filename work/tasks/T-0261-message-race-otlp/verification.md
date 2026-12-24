---
task: T-0261
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: cf0d081d8cdb0f44fb29233a55dc27f450864d13
verdict: pass
---

# T-0261 verification, round 3

Nothing blocks.

- **Round 1** (edd0ec7) failed. B1: the folders browser test made the browser run exit 1. B2: on Pages, an older action's late words replaced a newer action's, a refusal included.
- **Round 2** (b1fc124): both were fixed, but B3 was new. A bulk action's late refusal was never shown if the person had pressed Pin or Copy link meanwhile; `main` shows it.
- **Round 3** (this one): B3 is fixed, and B1 and B2 stay fixed.

## Suggestions

1. **Follow-up, already on `main`:** archive one page, press Pin on another before the answer, and the archive is then refused: the refusal is never shown, only the pin's words. I ran this on `main` (4048166) and on this branch, and both end the same way, so this task did not introduce it. The cause is that the screen's own words hide the fetcher's (`showing`). Restore and visibility go through the same code; I did not run them.

## Checked in this round

- **The diff** from b1fc124 is one commit: the condition `if (ok && mine !== actions.current) return;` in `begin()` of `pages.tsx` with its comment, one new test in `bulk-react.test.mjs`, `result.md`, and the contract's review-rounds lines (amended by the executive). Nothing else.
- **B3.** Bulk archive held, then Pin, then a 503: ends on "0 of 2 pages archived. 2 pages were not changed because something went wrong. They stay ticked." The same with Copy link in place of Pin. Both match `main`.
- **B2.** Drag with the re-read held, then an archive: refused, it ends on "Nothing was changed. Please try again."; done, on "The page is archived. …".
- **Page view.** Move to a space with the read held: no words until the page is read, then "Moved to Room."
- **The new test** fails with `pages.tsx` from b1fc124 (exit 1; two later tests in the file fail with it) and passes now.

**Runs**, in the refreshed clone with the lockfile's versions:

| Check | Exit | Result |
| --- | --- | --- |
| `npm run check`, `npm run lint:react`, `npm run build:app` | 0, 0, 0 | pass |
| Browser: `app-react folders-react bulk-react pins-react`, twice | 0, 0 | 40 passed each |

## Carried over from earlier rounds

The code these cover has not changed since.

- **Round 2, on b1fc124:** workers project 2006 passed; `scripts/deploy-guard` ok and its suite 723 passed; `access-account-react` and `app-comments-react` exit 0 three times; 12 neighbouring browser files exit 0. `ShortNameDialog`'s two callers are right. No effect or timer was added, and the refs hold only the action number. The `infra/MANUAL.md` sentence on Cloudflare Traces agrees with the documentation.
- **Round 1, on edd0ec7:** each race assertion fails with its route file put back to `main`. A re-read that fails behaves as on `main`. The dialog that shows a new key once is untouched and waits for no re-read. The guard refuses `otlp` and `logfwdr` in every spelling tried, and does not refuse the word inside a value.
- **Can logs or traces leave through the dashboard alone?** Workers Logs, Workers Traces and agent traces: no. Cloudflare Traces of the domain, and Workers Logpush (Workers Paid plan): yes. The manual forbids both without a decision. The Cloudflare account was not looked at.

## Not checked

- The whole browser suite; CI runs it.
- A bulk action refused for only some pages during a second action: the same code path, by reading.
- The one-render gap that `startTransition` closes, and any deploy or dry run with the two refused keys.
