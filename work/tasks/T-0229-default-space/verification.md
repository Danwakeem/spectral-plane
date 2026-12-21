---
task: T-0229
reviewer: independent-review
model: claude-opus-5-5
reviewed_head: 0227dd3dfbb9688673f997f2f2c12066b39943e6
verdict: pass-with-notes
---

# T-0229 verification (independent security review)

Reviewed `git diff origin/main...HEAD` (33 files) in `.worktrees/T-0229` at `0227dd3`. Every temporary mutation and probe was reverted (`git checkout -- <file>`, probe file deleted); `git status` was clean before this commit. Scratch: `/tmp/spectral-plane/T-0229-review/`.

## Checks run

| Command | Outcome |
| --- | --- |
| `npm run build:app` | built |
| `npm run check` | passed (both tsc projects) |
| `npm run lint:react` | passed, 0 warnings |
| `scripts/deploy-guard` | `deploy-guard: ok (2 wrangler config(s))` |
| `npx vitest run --project workers` | 67 files, **1695 passed** |
| `npx vitest run --project smoke` (alone) | 1 file, **55 passed** |
| `npx vitest run --config vitest.browser.config.ts access-account-react` | 1 file, **20 passed** (26 s for the file) |
| `git diff origin/main...HEAD -- workers/api/app \| grep useEffect\|useLayoutEffect\|useInsertionEffect\|setTimeout\|setInterval\|eslint-disable\|dangerouslySetInnerHTML` | no match |

## What I checked

1. **Credential identity.** The key path: `findAccountKey` already selected `k.id AS keyId` with `revoked_at IS NULL` and the account not suspended, so `credential: {kind: "key", id}` is the row the fingerprint matched. The OAuth path: library 1.4.2 `unwrapToken` reads the KV record `token:{userId}:{grantId}:{sha256(token)}` and returns the record's own `grantId`; the key includes the hash of the whole token, so the grant id cannot be chosen by a caller who does not hold that grant's token, and the account comes from the same record (`validateToken` → `validateAccessToken` → the same `unwrapToken`). Fail closed cannot break a working connector: `validateToken` succeeded on the same KV key a moment before, so the second read differs only at the exact expiry second. Refresh keeps the grant id (probe: default still used after a `refresh_token` exchange, `200`). House keys, founder key, legacy list, e2e key and sessions return before the changed lines and get no `credential` (existing `oauth`, `accounts`, `profiles`, `api` tests pass with only the additive `defaultSpace` field). Cost: one more KV read per OAuth call.
2. **Setting a default.** Probes (throwaway test, deleted) and the new tests: Viewer, non-member, member of another space, unknown UUID, account id, `"team"`, upper-cased space UUID, `"PERSONAL"`/`"Personal"`, house key → `404 {"error":{"code":"not_found","message":"no such space"}}` on HTTP, same body over MCP, no row written. App route: unknown space / `"garbage"` / missing `space` / `"personal"` → the same 404 bytes; another account's key → `404 "no such key"`, identical to a random UUID; another account's agent and `"A"×16` → `404 "no such agent"`; wrong csrf, no `Origin`, foreign `Origin`, and a bearer key at the route → `403 {"error":{"code":"refused"}}` with no row; success has `Cache-Control: no-store`; a held session gets `403 {"error":{"code":"held"}}` for set **and for clear** (row left in place). The SQL write re-checks the role with `spaceWriterSql`. Non-string `space` (number, null, missing) on `set_default_space`/`PUT` gets `invalid_request` instead (S-3; independent of any space, so no oracle).
3. **Publishing.** Only `publishArtifact` and `whoami` read the default (`grep getDefaultSpace`); revise, add_image and the other tools do not; app sessions have no `credential`. With no `space`, the stored id goes through `spaceAccess(..., "edit")` and the `create` statement's `intoSpaceBy` check, the same as an explicit `space`; `no_space` from the write is the refusal, not a fall-through. `"personal"` cannot collide: space ids must match `FOLDER_ID` (lowercase UUID). Probe: removed from the space → HTTP `403 refused` and MCP `isError`, words name no space, row kept, nothing published. Default + `visibility: "public"` → published **restricted** into the space (as an explicit space does, documented); `space: "personal"` + `"public"` → `CANNOT_MAKE_PUBLIC`, as before. Stale rows: a revoked key fails `findAccountKey` (401) before any row is read; revoked/replaced grants fail `validateToken`; grant and key ids are random, not re-used; an absorbed account must have no keys, and `spaceWriterSql` refuses an absorbed account. No path found to a shared space, or to Personal, by surprise.
4. **Answers.** `whoami` names the default only if `spaceAccess(edit)` passes now (probe after removal: `"defaultSpace":null`). The publish answer names the space only after a passing check and successful write. The app lists give the name only while the person is still a member (any role), with `usable`. No name leaks to a non-member.
5. **Isolation and cleanup (mutations, each reverted):**
   - M1 `getDefaultSpace` ignoring kind and credential (`WHERE account_id = ? LIMIT 1`): 3 tests in `default-space.test.ts` failed (the one-credential test, the app test, the revoke test).
   - M2 `revokeAccountKey` without the `DELETE`: 1 failed (revoke test).
   - M3 `revokeMyAgent` without `clearDefaultSpace`: 1 failed (revoke test).
   - M4 app route without the own-key / own-grant check: 1 failed ("another account's key or agent"). Even with it removed the row is keyed by the caller's account, so another account's credential could not read it.
   A new Allow is a new grant with no default (test "Another connection of the same account has none").
6. **Migration 0028.** One `CREATE TABLE`, no change to existing tables; old code never names it; new code is deployed after it. `rollback.test.ts` lists it and passes.
7. **Changed existing assertions.** All nine test files add `space: null` / `defaultSpace: null` to exact-shape checks or count the new tool (18 → 19 model tools); nothing removed. `spaces-agents.test.ts` excepts exactly `name !== "set_default_space"` from the "no space/invite/move tool" check (narrow; the tool cannot move a page or change membership). `look.test.ts` raises the cap 600 → 1100 and swaps phrases with the new words. `scripts/smoke` adds `"space"` to the exact key list plus `.space == null`; `smoke.test.mjs` adds the passing line and the second expected failure line for the whoami-cookie fault. None weakened.
8. **Words.** Accurate against the behaviour and short; see S-1, S-2 and S-9 for unclear spots. Names are described as data in `SPACE_WORDS`, the tool descriptions and the publish answer.
9. **App.** No effects, timers or suppressions; names are drawn as React text (browser test asserts `Design <b>team</b>` shows literally and `main b` count is 0). A refusal shows fixed words chosen by the code, not the server's words: that is this screen's own rule ("fixed, chosen by the code, never the server's"), so I did not count it against the change.

## Blocking findings

None.

## Suggestions

- **S-1** `DEFAULT_UNUSABLE` (`packages/core/src/capabilities.ts`) tells the agent "Say which space to publish in, or pass space "personal"". That can read as permission to retry into Personal, which contradicts `SPACE_WORDS`' "never fall back to their own pages". Suggested: `the default space of this key or agent cannot be used now, so nothing was published. Ask the person which space to publish in, or whether to use their own pages (space "personal"); do not choose for them.`
- **S-2** `SPACE_WORDS` opens with "if the person names no space, leave `space` out", then says to keep a named space for the conversation. Suggested first clause: `if the person has named no space in this conversation, leave `space` out of publish_artifact: …`. In the keep sentence, make clear that their own pages need `"personal"` on every publish while a default is set: `… until they name another or ask for their own pages (then pass space "personal" on each publish; leaving it out uses the default).`
- **S-3** `setMyDefaultSpace` answers `invalid_request` for a non-string `space` (HTTP 400), while a publish with `space: null` gets the unknown-space 404, and README line 450 says "a value that is not an id … all get the one unknown-space answer". This is not an oracle. Either use `noSuchSpace()` there or correct the README.
- **S-4** In `workers/api/README.md`, the `POST /v1/artifacts` row (line 29) still shows the answer as `{"artifactId","version":1,"viewUrl","visibility"}`, without `space`, and the `GET /v1/whoami` row does not mention `defaultSpace`.
- **S-5** The smoke step's `has("defaultSpace") | not` is always true for the e2e house key, so it shows only that the route answers unknown. That is fine for smoke, but the line "nothing changed" claims more than it checks.
- **S-6** The Access screen's success text says "goes to their own pages" to the person themselves. Suggested: "your own pages".
- **S-7** Rows of replaced or expired grants are never deleted, and `listDefaultSpaces` uses `LIMIT 100` with no `ORDER BY`. After many reconnects, the Access screen could show "Personal" for a live credential whose default is a space. That is unrealistic now. Clear the rows of the grants ended on a new Allow (`replace`), or select only the live credential ids.
- **S-8** Reconnecting the same connector (a new Allow) silently starts with no default. The publish answer's `space: null` says so, but the person may not notice. Carrying the default over on `replace` is a founder decision. Otherwise, say it on the Access row or in the README's Allow notes.
- **S-9** `"personal"` matches only in lowercase. `"Personal"`, the app's own label, gets the unknown-space answer. Accept it ignoring case, or say "lowercase" in the tool and field descriptions.
- **S-10** The header comment of `workers/api/src/oauth.ts` (line 5) lists the library API used as `OAuthAuthorizationServer`, `fetch` and `validateToken`. It now also uses `getOAuthApi().unwrapToken`, so the comment should name it.
- **S-11** Tests: the held-session test asserts only setting. Clearing is refused by the same line (shown by my probe), but one more assertion would pin it.
