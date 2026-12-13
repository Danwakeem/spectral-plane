---
task: T-0074
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 8db6c3771b82e345a385c75ae9521c7d0ee211ff
verdict: pass-with-notes
---

Round 2. Round 1 (head `d4eef63`, verdict `fail`) had one blocking issue: the gate parsed the body with `URLSearchParams` and the library with workerd's `formData()`, so `client_assertion%=…` hid a stranger's assertion from the gate, and the library then wrote a KV marker. This round re-checks that issue, the lines that changed, and the regressions the coordinator asked about. `git rev-parse HEAD` = `8db6c3771b82e345a385c75ae9521c7d0ee211ff`.

## Criteria

1. **Workerd tests, including the full exchange and refresh and the refusals.** Met. `npx vitest run --project workers`: `Test Files 24 passed (24)`, `Tests 737 passed (737)`. There is one new test (`chatgpt-assertion.test.ts:264`, five normalising or BOM bodies → 400, no KV operation). The stand-in is now ChatGPT's real document, field for field (`chatgpt-assertion.test.ts:68`).
2. **No existing assertion weakened.** Met. Since round 1 only `oauth.ts`, the README, `chatgpt-assertion.test.ts` and `result.md` changed (`git diff d4eef63..HEAD --stat`). No other test file changed.
3. **Checks pass.** Met. `npx tsc --noEmit -p .` exit 0; `scripts/deploy-guard`: `deploy-guard: ok (2 wrangler config(s))`; `--project smoke` `Tests 85 passed (85)`; `npm run test:browser` `Test Files 12 passed (12)`, `Tests 91 passed (91)`. I did not rerun shellcheck or `--project view`, because no file in their scope changed.
4. After merge: not checked here.

## Adversarial checks

These ran in workerd in a scratch copy of the head, with one extra probe test file and a KV namespace that records every call. The worktree was not changed.

**Round-1 blocking issue: fixed.** The gate (`oauth.ts:236-249`) now builds the exact `Request` the library receives (`onOwnOrigin`, same text and headers). It reads a clone with `formData()` (if that throws, the request is refused) and also reads the text with `URLSearchParams`. If either parse shows `client_assertion` or `client_assertion_type`, both must satisfy the rule. The library is then given that same object (`:249`). Because the gate and the library run the same parser on the same bytes, a mismatch between the two parsers can no longer get a request past the gate. Measured:
- The round-1 exploit (`client_assertion%=<stranger's signed JWT>&client_assertion_type%=…`, with and without `client_id`): `400 invalid_request`, KV `[]`. In round 1 it was `["get","put"]`.
- I sent 1,344 requests carrying a stranger's validly signed assertion under name variants. Prefixes: none, one or two BOMs, a space, `%EF%BB%BF`, `&`, `%`. Suffixes: `%`, `%%`, `%Z`, `%ZZ`, `%0`, `%2`, `%G0`, `%%41`, `+`, `%20`, `%00`, `%E2%80%8B`, a BOM, `%EF%BB%BF`, `%C0`. Each was tried with three spellings of `client_assertion_type`, in both orders, with and without `client_id`. Result: 1,144 got 400 and 200 got 401, with **zero KV operations and no 500**. The 401s are bodies where neither parser sees an assertion at all. The library then treats the request as a no-assertion request for the stranger's client and refuses it (`Client ID is required` or wrong auth method), before any KV call.
- Every round-1 probe still holds with KV `[]` and no 500:
  - duplicate or array `iss`, a BOM in the payload, trailing JSON, four parts, padding, an empty header, whitespace in the base64, an 11 KB payload;
  - an assertion in the query string only;
  - multipart, JSON, `text/plain` and a two-value Content-Type;
  - a forged ChatGPT assertion, including `alg` HS256 and `none`.
- Body reading: the library reads the original body after the gate read a clone. The successful exchanges show it can read it, and both reads come from one string body, so they get the same bytes. A urlencoded body cannot produce a File value. `typeof assertions[0] !== "string"` also guards that case.
- Still true, and now in the README: if `chatgpt.com/oauth/client.json` answers `410` or a redirect, the library makes one KV **delete** before sign-in (`doc410`/`doc302` → `["delete"]`). There is no write.

**The ChatGPT flow, with the real document:** Allow, then the exchange with an assertion (200), a publish at `/mcp` (ok), and a refresh with an assertion (200). A refresh with `client_id` and no assertion is also 200 (the document lists `none`). An exchange with `Content-Type: …; charset=utf-8`: 200.
- Audience: the issuer (`https://app.speck.page`) and the token endpoint (`https://app.speck.page/oauth/token`) are accepted, alone or in an array. `…/`, `…/oauth/token/` and `:443` are refused with 401.
- Logs: during the whole flow, nothing reached `console`.

**Public client (Claude-style, `none`) through the new parse:** exchange 200 and refresh 200 with each Content-Type I tried: none, `charset=utf-8`, `charset=UTF-8`, `charset="UTF-8"`, `charset=utf8`. With `charset=iso-8859-1`, workerd's `formData()` throws, so the gate answers `400` with the message "Client authentication by assertion is not supported". Before this change the library answered `400` "Request body must be valid application/x-www-form-urlencoded data" for the same request (round-1 probe). The status is the same, but the message is wrong for that body. No real client sends that charset.

**The `oauth.test.ts` expiry flake (2592001 against 2592000)** comes from the test, it existed before this task, and this change does not cause it. `oauth.test.ts:144` asserts `expiresAt - createdAt === 30 * 24 * 3600`. The library sets `createdAt` when Allow completes the authorization (`oauth-provider.js:5844`, `createdAt: now`). It sets `expiresAt` later, at the code exchange (`:3825`, `now + refreshTokenTTL`), and each uses its own whole-second `now`. When a second boundary falls between the Allow POST and the token request, the difference is 2592001. The new gate adds one `formData()` parse to the token request, so the window may grow by microseconds. That is negligible, and the race is the same without this change. A fix would assert a range of 2592000 to 2592001, or freeze the clock. That belongs to a test outside this task.

## Alignment

The change serves the objective: ChatGPT's exchange and refresh work with its real document. The list is still exact, and the check still happens before the library (AP-009). The fix reuses the library's own parser and adds no new pattern (AP-003). The tests run the real routes in workerd (AP-017). The README now describes the two-parse rule and the one KV delete on a 410 or redirect. No timers or `console` calls were added in product code.

## Blocking issues

None. The round-1 issue is fixed (evidence above).

## Suggestions

- A body that `formData()` cannot read (for example `charset=iso-8859-1`) is now refused with "Client authentication by assertion is not supported", even when it has no assertion. A neutral message such as "The request body could not be read" would be accurate. The status (400) is unchanged.
- `oauth.test.ts:144` is a clock-boundary flake that existed before this task. Assert 2592000 to 2592001, or freeze time, in a later task.
- Things that could still stop the real ChatGPT, unchanged since round 1 and not testable here:
  - an `aud` spelled another way, for example with a trailing slash;
  - Cloudflare bot protection refusing the Worker's fetch of `chatgpt.com/oauth/jwks.json`;
  - a `resource` other than `https://app.speck.page/mcp`, or a URI it covers;
  - a webview that ignores the meta-refresh page after Allow.

  Criterion 4 (the founder connecting for real) is the test of these.
