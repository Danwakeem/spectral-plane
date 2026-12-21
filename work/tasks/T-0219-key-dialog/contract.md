---
id: T-0219
title: "Make a key in an in-app dialog"
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-009, AP-017]
risk: boundary
---

## Objective
The founder, 2026-12-21: "Move 'Make a key' into an in-app dialog too." Since T-0216 (`AGENTS.md`, the `app.ts` row, FDN-095) a secret shown once may be shown in the React app the standard way: "answered once to a session-only `POST` with the form token and `Origin` checks and `Cache-Control: no-store`, held in memory only, never put in browser storage, an address or a log, and never copied by Copy link." Today "Make a key" in the app is a plain form post to a server-rendered page that shows the key once (R-0018, choice A5 a; `shownKey` in `workers/api/src/app.ts`). This build shows the new key in a dialog of the app instead, as a new page invite link is shown in the Sharing dialog (`POST /_api/pages/access/invite`, T-0182).

## Scope
1. A session-only route in `workers/api/src/app-react.ts`, one case over the existing capability (`makeMyKey`; no second way to make a key in `capabilities.ts`): it answers the new key once as JSON with `Cache-Control: no-store`, with the same refusals as the other `/_api/` routes (no session, bad form token, foreign `Origin`, a held session if the capability refuses one today). The capability's rules (how many keys, names, who may) do not change.
2. The app's keys screen: "Make a key" opens a dialog (a modal like the app's others) with the name field the form has today; on success the same dialog shows the key once, as text, with a Copy button and the words that it will not be shown again; closing the dialog drops it. The key is held in component state only: never in `localStorage`/`sessionStorage`, a cookie, the address, router state or loader data that survives the dialog, a log, or an error report. After closing, the keys list shows the new key's row (name, date), never its secret. Wherever else the app offers "Make a key" (for example the empty Pages state), it opens the same dialog or leads to it.
3. The old path: remove the server-rendered "key shown once" page and its form-post route if nothing else needs them (one way to do a thing, AP-003); if something does (say what: for example a sign-in or connector flow, or `scripts/smoke`), keep exactly that use and say so. Update `scripts/smoke` and its test where they exercised the old path without a session, so the boundary they checked (no key without a session; a stranger's `Origin` refused) is still checked on the new route.
4. `workers/api/README.md` ("Keys") says how a key is made and shown now.
- Out of scope: revoking a key (unchanged); keys for agents made through MCP (`create_account_key`, founder only); any change to what a key can do.

## Threat model
The boundary is publish keys: a key lets an agent publish, revise and take down as the person.
- Only a signed-in person, by their own action in the app, gets a new key: the route refuses no session, a bad or missing form token, a foreign or missing `Origin` as the other state-changing `/_api/` routes do, and a `GET`. A cross-site page cannot make a key for a signed-in visitor or read the answer.
- The key appears in exactly one response body, once. No other route returns it; the list never does. The response is `no-store`; nothing caches it (no service worker exists; say so if that is still true).
- The key is not written anywhere a later script or person could read it: not browser storage, not the address or history state, not a log line on the server (check what the Worker logs for this route) or in the browser console.
- The app draws the key as text; the name the person typed is drawn as text.
- Copy puts the key on the clipboard only when the person presses Copy in this dialog; the app's other Copy link actions never copy a key.
- The stored form of the key (hash) and every check of a key on `/v1` and MCP are unchanged; existing keys keep working; revoke works as before.
- Removing the old page removes a route: nothing else of `app.ts` (sign-in, the Allow screen, the join question, invite accept pages, error pages) changes.

## Acceptance criteria
1. In a browser: Make a key, name it, see the key once in the dialog, copy it, close; the list shows the new row; the key works on `/v1` (publish a page with it in the test); reopening the dialog or reloading never shows it again. One browser test of this main path (extend the existing keys browser test if there is one); say the added time.
2. Workers tests for the route: the refusals of the threat model, `no-store`, the key in exactly one answer, the capability's existing limits still enforced.
3. A search of the built app and the route for the ways a key could leak (storage, address, logs) finds none; say what you searched.
4. `npm run check`, `npm run lint:react`, `npm run build:app`, `npx vitest run --project workers`, `--project view` (the known `sdk.test.mjs` failure in a worktree aside), `--project smoke`, `scripts/deploy-guard`, and the browser tests that touch keys, the Access screen and `stay-signed-in` pass.

## Binding rules
FDN-027: no `useEffect`, `useLayoutEffect` or `useInsertionEffect`; no `setTimeout` or `setInterval`; no lint suppressions. Never write a real key into a file of the repository, a commit message or your report.

## Budget / stopping condition
About 100 tool steps. Do not use `git stash`. Never run `playwright install` (browser tests: `npx vitest run --config vitest.browser.config.ts <names>`), never reach the Cloudflare account. Commit on this branch; do not push.
Review rounds: 0
