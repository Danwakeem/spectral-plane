---
task: T-0055
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 1fa6f215e15329a730d934ece9175b1716f0b1e3
verdict: pass-with-notes
---

# Verification of T-0055 (per-key secrets and whoami)

I reviewed `git diff origin/main...HEAD` at `1fa6f21`. I read `packages/core/src/auth.ts` line by line and checked each line of the contract's threat model against it. I also probed it in workerd with hostile `env` objects and `Authorization` headers. Nothing blocks. The suggestions below can wait for K-2 or K-3.

## Which `packages/core` the tests loaded

The main checkout at `/home/user/spectral-plane` is now at the same commit, `1fa6f21`. So a run that resolved to it would also pass, and a pass alone proves nothing. I ran everything in a clean copy:

- `git archive HEAD` into `$TMPDIR/spectral-plane/T-0055/review.StftHI`.
- A fresh `node_modules` that links every package of the main checkout's `node_modules` except `@spectral`. Its `@spectral/{core,api,view}` link into the copy (`readlink -f` gives `…/review.StftHI/packages/core`). `workers/api/node_modules/zod` is linked too.
- A sentinel. I appended `export const __REVIEW_SENTINEL = "scratch-T0055"` to the copy's `packages/core/src/index.ts`, and for one run I made the copy's `whoami` return the label `SCRATCH-PROBE`. A probe test checked both: the sentinel from a direct import, and `GET /v1/whoami` through the Worker answering `{"label":"SCRATCH-PROBE","via":"legacy-list"}`. It passed. So both the test process and the bundled Worker load the copy.
- I then restored `capabilities.ts`, and `cmp` against `git show HEAD:` showed it identical. Every later run used the reviewed code plus the sentinel export only.
- The view and smoke suites bundle relative to the root of the copy (`workers/view/test/workers.mjs:9`, `smoke.test.mjs:12`), so they test the copy too.

## Criteria

1. **Pass.** The worker's `workers/api/test/keys.test.ts` covers each item of the criterion. My own probes in the copy, 11 tests, all pass:
   - **No other binding acts as a key.** Names that open nothing: `PUBLISH_KEY_HASHES`, `POSTHOG_PROJECT_TOKEN`, `VIEW_BASE`, `KEY_GUEST`, names with spaces or a newline, `key_e2e`, `KEY_FOUNDER_`, `KEY_E2E2`, `XKEY_E2E`, `KEY_AGENT_A-B`, `KEY_AGENT_A.B`, a Cyrillic `А`, a Turkish `İ`, and `"KEY_AGENT_A\nKEY_E2E"`. I tried each holding both the key and its fingerprint.
   - **Labels.** These names all give labels that match `^(e2e|founder|agent:[a-z0-9]+(-[a-z0-9]+)*)$`: `KEY_AGENT_0`, `KEY_AGENT_A1_B2`, `KEY_AGENT_GUEST` (gives `agent:guest`, not `guest`), `KEY_AGENT_E2E` (gives `agent:e2e`, not `e2e`), and a 5,000-character name.
   - **Prototype names and accessors.** Own `__proto__`, `constructor` and `hasOwnProperty` from `JSON.parse` are ignored. So are an inherited `KEY_E2E` (from `Object.create`), a non-enumerable one and a Symbol-named one. A null-prototype `env` works.
   - **Non-strings.** A `String` object, an array, an object with `toString`, and the real D1 and R2 objects are all ignored. The real workerd `env` spread with one `KEY_AGENT_REAL` added works.
   - **Values.** `128` characters opens and `129` doesn't. A bare lowercase 64-hex value, and the key it is the fingerprint of, both stay shut. Presenting the stored `sha256:…` string, or the bare fingerprint, opens nothing. A 64-hex key from today's list, moved into a `KEY_…` secret as `sha256:` plus its fingerprint, is accepted with `via: key-secret`. That is the intended migration path.
   - **Clashes.** These are refused: a key held as a key in one secret and as a fingerprint in another, across different labels, and held by three secrets. A secret beats the old list for the same key, and the other keys in the list keep working.
   - **Old list.** It behaves as on `main` (compared with `git show origin/main:packages/core/src/auth.ts`). The first match wins when one hash appears twice. An upper-case hash is not matched, as before. Non-string values are skipped. An empty key gives `null`.
   - **Nothing is kept between calls.** Changing or deleting a value on the same `env` object takes effect on the next call. There are no module-level variables except the constant regexes.
   - **Many keys.** 5,000 `KEY_AGENT_N…` secrets took 90 ms for two calls.
2. **Pass.** Over HTTP, with `KEY_AGENT_PROBE` set on the real `env`, 11 refused requests gave a status, body and header set (except `Date`) identical to a request with no key:
   - two spaces after `Bearer`
   - text after the key
   - `Basic`
   - two keys separated by a comma
   - an unknown key
   - a bare `Bearer`
   - `Origin: null`
   - `Sec-Fetch-Site: same-origin`
   - `Sec-Fetch-Site: none`
   - the `sha256:` fingerprint as the key
   - the bare fingerprint as the key

   Lower-case `bearer` works, as before (`context.ts:17`, unchanged). The 200 body holds neither the key nor its hash. `HEAD`, `PUT` and `DELETE /v1/whoami` answer 404. The worker's test checks that HTTP and MCP answer alike (`keys.test.ts:202-246`); I read it and it ran in the copy. The `Origin` / `Sec-Fetch-Site` rule is in `principalOf` (`workers/api/src/context.ts:16`), which every route uses, `whoami` included. No flag is involved (`http.ts:64-65`; `mcp.ts:248-257` has no `isFlagEnabled`).
3. **Pass.** All of these ran in the copy:
   - `npx tsc -p tsconfig.json` (`npm run check`): exit 0, without my probe files.
   - `npx vitest run --project workers`: 16 files and 551 tests passed. That is the worker's 14 files and 539 tests plus my 2 probe files and 12 tests.
   - `npx vitest run --project smoke`: 42 of 42 passed.
   - `npx vitest run --project view`: 10 files and 395 tests passed.

   In the worktree:
   - `scripts/deploy-guard`: `ok (2 wrangler config(s))`
   - `scripts/work-check lint`: `52 task(s) ok`, also with this file in place.
   - `shellcheck scripts/smoke`: clean.
   - `scripts/work-check contract-diff origin/main`: `51 contract(s) unchanged … apart from status`.

   The smoke check accepts both `via` values. Against hand-made bodies, the `jq` filter accepts `{"label":"e2e","via":"key-secret"}` and `{"label":"e2e","via":"legacy-list"}`. It rejects `via: "other"`, an extra field, and `label: "founder"`.

Criteria 4 and 5 can only be checked after the deploy, and I did not check them. I made no call to production.

## Threat model, line by line

- **No value outside the two forms opens anything.** Holds (`auth.ts:33-38`). A value counts only if it is `sha256:` plus 64 lowercase hex, or 32 to 128 ASCII letters and digits that are not exactly 64 lowercase hex.
- **No binding outside the three name shapes acts as a key.** Holds (`auth.ts:16`, `64-69`). The check uses `Object.keys`, an anchored ASCII regex and `typeof value === "string"`. `PUBLISH_KEY_HASHES` is only parsed as the old list, never compared as a key.
- **Labels are only `e2e`, `founder` or `agent:[a-z0-9-]+`, never `guest`.** Holds for `KEY_…` secrets (`auth.ts:24-30`). The old list is unchanged and takes any label it is given (see S2).
- **Nothing is cached.** Holds. Everything is built inside `authenticate` from its `env` argument.
- **Clashes fail closed.** Holds (`auth.ts:71-73`). Two or more matches give `null`, and the request does not fall through to the old list.
- **An unauthenticated caller learns nothing.** Holds. Refusals are byte-identical to a missing key. All secret fingerprints are compared without an early exit. Only the old list uses `find`, which stops at the first match, as on `main`. Time depends only on how many keys there are.
- **Nothing is logged, echoed or stored.** Holds. The `whoami` path has no `logEvent` (`grep logEvent workers/api/src`). The response holds only `label` and `via`.
- **Take-down and the viewer.** Unchanged. The view suite passes.
- **Nothing else authenticates on the old path.** Holds. `principalOf` in `workers/api/src/context.ts` is the only caller of `authenticate`. Outside test configs, nothing else reads `PUBLISH_KEY_HASHES`. `workers/api/src/view.ts` does no key authentication.

Scope: the branch changes `packages/core`, `workers/api/{src,test,smoke-test,README.md}`, `scripts/smoke` and the task records. It changes no `infra/`, `.github/`, governance files or other scripts, and adds no dependency. The README matches the code.

## Blocking findings

None.

## Suggestions (non-blocking)

- **S1.** A 64-character upper-case hex value is in key form. The bare-fingerprint refusal (`auth.ts:22`) checks only lower-case hex, so such a value is accepted as a key. A fingerprint pasted in upper case without `sha256:` therefore becomes a working key: the upper-case string itself works, but not the real key. This matches the contract's wording ("exactly 64 lowercase hex characters"), and `shasum` prints lower case, so the risk is small. Consider refusing `/^[0-9a-fA-F]{64}$/` in K-2.
- **S2.** The old list still accepts any label, `guest` included, as it did on `main`. K-3 removes the list. Until then, the manual for K-2 could say not to add new labels to it.
- **S3.** `flagDistinctId` (`workers/api/src/flags.ts:123-126`) sends a label to PostHog only if it is `e2e` or `agent:…`, so a `founder` key is evaluated as `guest` for feature flags. This code predates the task, but `KEY_FOUNDER` is the first real source of that label. If the founder key should see flags that are on for agents, K-2 should note or change this.
- **S4.** A value with a trailing newline opens nothing. That fails closed, but `printf '%s\n' … | wrangler secret put` would silently give a dead key. K-2's manual should say to use `printf %s`. `whoami` will show the problem quickly.
- **S5.** The comment at `auth.ts:76` says early exit "leaks nothing useful". That is true, but only the old list exits early now. The comment could say so.

## What I ran

All runs were in the scratch copy `$TMPDIR/spectral-plane/T-0055/review.StftHI`, except where the list says otherwise. My probe tests are kept outside the copy's tree at `$TMPDIR/spectral-plane/T-0055/probes/` (`zz-probe-sentinel.test.ts`, `zz-probe-review.test.ts`). The only file I changed in the worktree is this one.

- the sentinel probe described above
- `npx vitest run --project workers` (with the probes)
- `npx tsc -p tsconfig.json` (without the probes)
- `npx vitest run --project smoke`
- `npx vitest run --project view`
- in the worktree: `scripts/deploy-guard`, `scripts/work-check lint`, `shellcheck scripts/smoke`, `scripts/work-check contract-diff origin/main`
- `jq` against hand-made `whoami` bodies
- `git diff --name-only origin/main...HEAD`, to check scope
