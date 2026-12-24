# T-0261 result: the outcome words wait for the list on three screens; the guard refuses `otlp` and `logfwdr`

## The message race

Each screen was shown to have it by holding the re-read in a browser test and finding the words drawn over the old list.
Display only: in every case the server had already done the action. No server code or message text changed; no effect, no
timer.

| Screen | Raced? | Shown by | Change |
| --- | --- | --- | --- |
| Access (`access.tsx`) | yes | `access-account-react.test.mjs`, revoke: the key answers 401, its row says "In use", "The key was revoked." is shown | no words while the fetcher is `loading` |
| Pages (`pages.tsx`), the fetcher's words | yes | `app-react.test.mjs`, archive: the public link answers 404, the card is still listed | the same |
| Pages, words said by the screen's own `say` | yes | `folders-react.test.mjs`, drag move: "Moved the page Alpha to Work." with the card still there | `say` after `await revalidator.revalidate()` (move, move to a space, folder made, renamed, deleted, short name) |
| Page view (`page-comments.tsx`), the fetcher's words | yes | `app-comments-react.test.mjs`, restore: "This page is archived" still shown | no words while the fetcher is `loading` |
| Page view, "Moved to …" and short name | yes for the move | a throwaway probe (not committed): words shown while the page read was held, 1 before and 0 after | said after the re-read |

All four committed assertions failed on the old code (`expected 1 to be +0`) and pass on the new. Every earlier assertion
is unchanged.

**A second, one-render gap.** React Router puts the list it has read on screen in a React transition. Words set right after
`await revalidate()` were committed one render before it: a throwaway `MutationObserver` probe saw "Moved the page Alpha to
Work." inserted with the Alpha card still in the document. So those words are now set in `startTransition` too, and the
probe then saw no Alpha card. Measured on the drag move only; no committed test asserts it.

Not changed, or not reproduced:

- Pages, pin and unpin: the words come before the re-read, but the card already shows the new state (the screen's own
  optimistic choice), so there is nothing stale to contradict.
- Pages, bulk actions: already said after the re-read.
- Pages, move to a space, folder made and deleted, short name, and the page view's short name: the same code shape as the
  shown cases, changed with them, not reproduced one by one.
- While one of the screen's own `say` paths re-reads, the words of an **earlier** action stay up until the new ones replace
  them.
- The page view's comment writes draw no success words. The Sharing dialog (`components/sharing.tsx`) draws only refusals.

## The deploy guard

- `scripts/deploy-guard` refuses a key named `otlp` or `logfwdr` at any depth of either Wrangler config, whatever its
  value. As a type inside `unsafe.bindings` they were already refused with `unsafe`.
- New cases: both keys, on both Workers, at the top level and under `env`; `previews.otlp` on both; and the two messages for
  a changed `observability` block, which now end "the expected value is `API_OBSERVABILITY` (or `VIEW_OBSERVABILITY`) in
  scripts/deploy-guard". The count goes from 710 to 722; with the old guard the 12 new ones fail.
- `infra/MANUAL.md` names both, and says to select no export destination in agent tracing settings.

## What was checked against documentation (2026-12-24)

Verified:

- `otlp` is a top-level object, `{"binding": "OTLP"}` (`[otlp]` in TOML), Wrangler 4.172.0 or later
  (developers.cloudflare.com/agents/runtime/observability/tracing/). The config schema of the `wrangler@4.176.0` package
  (the lockfile's version, downloaded and read, not run) has `otlp` (`binding`, `remote`) at the top level, under `env`
  (not inherited) and in `previews`.
- `logfwdr` is `{"bindings": [{"name", "destination"}]}` at the top level and under `env` in the same schema. The `cf` CLI's
  page lists `bindings.logfwdr({destination})` as "A binding that forwards logs to logfwdr".

Not verified:

- The Wrangler configuration page names neither `otlp` nor `logfwdr`. Nothing was read about where `logfwdr` sends or who
  may use it.
- Neither key was tried: no deploy and no dry run with them.

**A dashboard setting the guard cannot see.** Agent traces are turned on, and an external destination is chosen, in the
account's Observability settings. The tracing page's setup also requires the `otlp` binding, and describes no way to send
agent traces without it. So the dashboard alone turns no export on while the guard refuses the binding; this was judged not
to meet the contract's stopping condition. That no export works without the binding is the reading of that page, which does
not say it in so many words.

## Checks

| Check | Result |
| --- | --- |
| `npm run check`, `npm run lint:react` | pass |
| `npx vitest run --project workers` | 77 files, 1928 passed |
| Browser: 16 files of the three screens and their neighbours | 108 passed |
| Browser: 10 more (account, sign-in, browse, sideways scroll, screenshots, state, keys, old addresses) | 69 passed |
| `scripts/deploy-guard` | ok, 2 configs |
| `bash scripts/deploy-guard.test.sh`, `shellcheck` on the two files | 722 passed, 0 failed; clean |
| `scripts/work-check lint` | pass |

The whole browser suite was not run here; CI runs it. The local `node_modules` holds Wrangler 4.170.0, older than the
lockfile's 4.176.0, so the browser and workers runs used it.

## Fix round 1

The review failed on two points. Both are fixed; a sentence was added to the manual.

- **B1, the browser run exited 1.** `folders-react.test.mjs` unrouted right after releasing the held read, so the held
  request was answered twice. It now unroutes after the card has left. The other three held reads already unroute only
  after something the answer draws. Runs are judged by exit code; the figures above were read from test counts.
- **B2, an older action's late words replaced a newer action's.** Every action now takes a number as it starts, kept in a
  ref, and words that come later (after an answer or a re-read) are drawn only if no newer action has started
  (`pages.tsx`: pin, bulk, move, move to a space, the folder actions, short name; `page-comments.tsx`: move to a space,
  short name). `ShortNameDialog` takes `start` in place of `done`, so its number is taken at Save. No effect, no timer.
  New test in `app-react.test.mjs`: a drag move with its re-read held, then an archive answered 503; the refusal is what
  shows. It failed before the change (the refusal never stayed on screen) and passes after. The page view's guard has no
  test of its own.
- A consequence: an older action's late **success** is dropped when the person has started something newer. Its late
  refusal or partial failure is still drawn (corrected in round 2; round 1 dropped those too, which was B3).
- `infra/MANUAL.md` also says that Cloudflare Traces for `speck.page` can be exported from the dashboard alone, and not to
  without a founder decision. This is as the coordinator gave it; the documentation was not read again for it.

| Check, on the branch rebased over T-0260 and T-0262 | Exit | Result |
| --- | --- | --- |
| Browser, three times: `access-account-react app-react folders-react app-comments-react bulk-react pins-react spaces-react short-names-react page-view-react` | 0, 0, 0 | 77 passed each |
| `npm run check`, `npm run lint:react` | 0, 0 | pass |
| `npx vitest run --project workers` | 0 | 79 files, 2006 passed |
| `scripts/deploy-guard` | 0 | ok |
| `bash scripts/deploy-guard.test.sh` | 0 | 723 passed, 0 failed |

## Fix round 2

- **B3, a late refusal was dropped.** `begin()` in `pages.tsx` dropped every late word after a newer action, so a bulk
  archive that failed after Pin was pressed was never reported. It now drops only successes
  (`if (ok && mine !== actions.current) return;`). That covers every refusal that arrives through it: pin, bulk (whole and
  partial) and the drag move. The dialogs draw their own refusals and do not pass through it.
- `page-comments.tsx` has the same guard without the condition. Its late calls (`sayLater`, move to a space and short name)
  only ever say successes; its one refusal through `say`, Copy link's, takes its number as it is drawn, so it always
  shows. Read in the code, not changed.
- New test in `bulk-react.test.mjs`: a bulk archive held, Gamma pinned, then the bulk request answered 503; the refusal is
  what shows. It failed on b1fc124 (exit 1, the words never appeared) and passes after. The B2 test still passes.
- Not changed, and the same on `main`: the refusal of a one-page action sent through the screen's fetcher (archive,
  restore, visibility) is not shown if the screen says something of its own after that action was sent, for example a pin.
  Read in the code, not run.

| Check | Exit | Result |
| --- | --- | --- |
| Browser, twice: `app-react folders-react bulk-react pins-react access-account-react app-comments-react` | 0, 0 | 72 passed each |
| `npm run check`, `npm run lint:react` | 0, 0 | pass |
| `scripts/work-check lint` | 0 | pass |
