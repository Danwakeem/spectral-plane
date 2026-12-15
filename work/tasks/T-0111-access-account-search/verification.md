---
task: T-0111
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 06f149c994051ae0a6f87cd741d9d2a6a159ec01
verdict: pass-with-notes
---

# T-0111 verification

Round 1. HEAD 06f149c is one commit on origin/main (3513d1f). Risk `boundary`. I reviewed `git diff origin/main HEAD` against the contract. I read the adapter (`workers/api/src/app-react.ts`), the core and store changes, the four React files (`lib/api.ts`, `routes/access.tsx`, `routes/account.tsx`, `routes/pages.tsx`), the top bar, the lint change, the new smoke steps and their harness cases, and the workerd tests. I skimmed the browser test and the screenshots. Nothing blocks. The notes below are suggestions.

## 1. Checks on this head (run by me)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit -p .` | exit 0 |
| `npm run lint:react` | exit 0, clean |
| `npm run build:app` | built (only Vite's usual chunk-size warning) |
| `npx vitest run --project workers` | 38 files, 1126 passed |
| `npx vitest run --project view` | 14 files, 407 passed |
| `npx vitest run --project smoke` | 1 file, 159 passed |
| `npx vitest run --config vitest.browser.config.ts` | 27 files, 291 passed, 3 skipped (opt-in screenshot tests) |
| `shellcheck scripts/*` | clean |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `bash scripts/deploy-guard.test.sh` | 552 passed, 0 failed |
| `scripts/work-check lint` | 106 tasks ok |

`git diff origin/main HEAD -- workers/view/src infra` is empty. `git ls-files workers/api/app-dist` is empty. After every experiment, `git status` showed only this file.

### The tests ran this worktree's code
`node_modules` is a real directory in this worktree. In `workers/api/src/store.ts` `listMine`, I widened the owner condition to `a.owner = ?1 OR a.owner IS NOT NULL OR …`, so every account's pages were returned. `app-access-account.test.ts` then failed (1 failed, 13 passed: the search test, which checks for another account's pages). I restored the file with `git checkout --`.

### The S1 lint, checked by a probe
I added a temporary file `workers/api/app/src/zz-probe.ts` and then deleted it:
- `const g = globalThis; g.setTimeout(...)`: error.
- `w["setInterval"](...)`, `const { setTimeout: t } = globalThis`, `(0, globalThis.setTimeout)(...)`: each an error.
- Without the probe, `npm run lint:react` passes.
`grep` finds no `useEffect`, `useLayoutEffect`, `dangerouslySetInnerHTML`, `setTimeout` or `setInterval` in `workers/api/app/src`, and no `waitForTimeout` or sleep in the new browser test or fixture.

## 2. Publish keys: pass
- **No key in JSON.** `GET /_api/keys` maps every row through `keyOf` to `{id, name, createdAt, inUse}`. `listMyKeys` never reads the fingerprint. No route calls `makeMyKey`. The workerd test checks that the answer holds neither account's key, the hash, the session token or another account's name.
- **No key in the app.** Make a key in `access.tsx` is a plain `<form method="post" action="/keys">` with the hidden `csrf`. The browser leaves the app, and the server-rendered page shows the key. No key passes through a loader, an action or React state. The browser test searches every `/_api/` and `/next/` body for the key.
- **Nothing logged.** The adapter has no `console` call.
- **Revoke only your own.** `revokeMyKey` revokes with `{accountId: session's, keyId}`. `revokeMyAgent` lists the session account's grants first and names only one of those to the library. For both, another account's id gets the same `404 {"error":{"code":"not_found"}}` as a made-up id. The workerd tests use a second account: its key keeps publishing (`keyWorks(theirs)`), and its grant is still listed after the attempt.
- **Who can revoke.** Both revoke routes need the session cookie, the form token (checked in the core by `personOf(…, true)`) and the exact `Origin`.

## 3. The `/_api/` rules: pass
All 15 routes go through one `apiRoute`:
- A route that is not in `KNOWN`, which lists exact `METHOD path` pairs, is an unknown route. Every new state-changing route is POST only. A GET of a POST path, for example `GET /_api/keys/revoke`, is not in `KNOWN` and falls through to the unknown route, so no GET changes state.
- `Authorization` present: `403`.
- Every POST goes through T-0107's `jsonBody` before the session is read: the exact `Origin`, `Sec-Fetch-Site` absent or same-origin, `application/json`, at most 2,048 bytes (declared and counted), and one unambiguous JSON object.
- No session: `401`.
- The form token is checked by each capability. No route skips one.
- `jsonAnswer` keeps the fixed header set. It sends a `Set-Cookie` only from `ways/remove`, and only `noSession()`, which clears the session. No CORS header.
- `errorAnswer(…, true)` passes the core's `message` only for the name, picture and search refusals. Those words are fixed or describe characters. They are not the request's text, and React draws them as text.
- The workerd test sends 22 kinds of bad request to each of the 8 new POST routes and compares the database rows before and after.

## 4. AP-009 and the `query` deviation: pass
- The adapter only parses, calls one capability and shapes the answer. All authorization stays in the core.
- `queryWords` is the old inline block of `listArtifacts`, moved without a change. `listArtifacts` behaves as before.
- With no query, `listMine`'s `titleHas` is empty and nothing more is bound, so the SQL is as before apart from whitespace.
- With a query, each word is a bound parameter `?6…`, used in `instr(lower(…), lower(?n))` (D1 limits `LIKE` patterns to 50 bytes). The words are added with `AND` after the parenthesised owner condition, so they can only narrow the person's own rows. The most words is 50, because a query is at most 100 characters, which stays under D1's bound-parameter limit.
- The workerd search test checks that no other account's pages appear. The break-and-restore above shows that the test notices if they do.

## 5. Account changes: pass
- Removing the last way returns `outcome: "last"` from the unchanged `removeWay`. The screen says "Nothing was removed". The workerd test covers it.
- The name and picture rules are the unchanged `setDisplayName` and `setPictureFromProvider`.
- Add a way is a plain `<form method="post" action="/account/add/<provider>">` with `csrf`.
- `workers/api/src/app.ts` and `oauth.ts` have no diff, so the sign-in, Allow, join and error pages and their policy strings are untouched.
- `GET /_api/account` returns our own `/account/picture/<id>`, never the provider's address. The test checks that the answer has no email, hash or other account.

## 6. Existing behaviour: pass
- The three changed `href` assertions in `app-react.test.mjs` follow from the contract's scope ("The top bar's Access link goes here"; "The top bar's person menu links here"). They contradict AC4's "no assertion changed" only on its face. I accept them.
- Old `/keys`, `/account` and `/pages`: their handlers have no diff. Old `/pages` calls `listMyPages` with no query, which is unchanged (see §4). The full workers, view and browser suites pass.

## 7. Production smoke: will hold
The new steps run with no session and no cookie, like T-0107's `/next/pages` steps, which already pass in production:
- `/next/access` and `/next/account`: `303 /` with the app's header set and no cookie.
- `GET /_api/keys`, `/_api/agents` and `/_api/account`: `401 {"error":{"code":"unauthorized"}}`.
- Four POST routes with the app's `Origin` and `{}`: `jsonBody` passes, then there is no session, so `401`.
- The same POSTs with `Origin: https://elsewhere.invalid`: `403`.

curl sends no `Sec-Fetch-Site`, so none of this depends on the browser. No step needs a session or changes state. Each new step has a failing harness case, and the passing run lists both new `ok` lines.

## Blocking findings
None.

## Suggestions (none needs another round)
- **S1. A held session can still try Make a key.** `GET /_api/keys` returns `held`, but `access.tsx` ignores it and always offers Make a key (until 5 keys are in use). A held session posts to `/keys` and is redirected to the old `/keys?done=held` page with its message. That is safe but leaves the app. The old page behaves the same way, so this is not a regression. Consider showing the held words in place of the form.
- **S2. The forms lead back to the old pages.** After Make a key or a refused key, the server-rendered pages lead to the old `/keys`, as the result says. Do this in the B5 cut-over.
- **S3. A stale comment.** The header comment of `app-react.ts` still says "Flag off, or the lookup failing: nothing here answers". There are no flags since T-0109. Remove the line.
- **S4. Empty `?q=`.** It shows the full list without asking the server. The contract allows this, but the README line "an empty `q` is the whole list" is the only record of it, and `"   "` is refused while `""` is not. That is fine, and worth knowing.
- **S5. Contract wording.** AC4 "no assertion changed" and the scope's link move conflict. Future contracts should name the assertions that are expected to change.

## Threat-model summary
- Publish keys: no key in any `/_api/` answer, log or React state; revoke only within the session's account, needing the cookie, the form token and the exact Origin.
- Take-down: untouched apart from the shared `listMine` filter.
- What the public viewer serves: `workers/view/src` has no diff.
