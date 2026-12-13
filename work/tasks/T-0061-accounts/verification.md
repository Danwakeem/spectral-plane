---
task: T-0061
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: df12aec477027d534d58cf880ad2024b3fae9bbe
verdict: pass-with-notes
---

## Criteria
Reviewed `git diff origin/main HEAD` (20 files, +743/-41) in `.worktrees/T-0061`. Contract read before `result.md`.

1. **Own key: publish, list only its own, update, take down, put back, HTTP and MCP; whoami `user:<id>`** — holds. `accounts.test.ts` "publishes, lists only its own pages…" passes; my probes also published, took down and put back a person's page and read its state through `tasks/get`. `publishArtifact` stores `owner: ctx.principal.account ?? null` (`packages/core/src/capabilities.ts:222`); `whoami` returns `{label:"user:<id>", via:"account-key"}` (`packages/core/src/auth.ts:89-91`). In production, updating depends on `spectral-revise` (see "Feature flags" below).
2. **`not_found` across the boundary, both directions, by id, link and list** — holds. One rule, `mayActOn(principal, createdBy, owner)` (`capabilities.ts:140-143`), is used by get (also by link), read, revise (also restore by `fromVersion`), take down, put back, preview image, set/read state, and the wait task (through `readState`). `list` filters in SQL (`workers/api/src/store.ts:92-108`: `(?5 IS NULL AND a.owner IS NULL AND e2e-split) OR a.owner = ?5`). The cursor only sets the position, so a cursor taken from another account's list shows nothing (probe).
3. **Revoked key gets 401 on the next request; no sixth live key** — holds. `findAccountKey` reads `revoked_at IS NULL` on every request and caches nothing (`store.ts:126-130`). The limit is one `INSERT … SELECT … WHERE (SELECT COUNT(*) …) < ?6` (`store.ts:144-152`). Probe: 10 parallel make-key calls on an account with 1 key gave exactly 4 × `201`, and 5 live keys.
4. **Existing keys behave as before** — holds. The four changed existing files only add things. `api.test.ts` adds three tool names. `rollback.test.ts` adds `0006_accounts.sql` to the migration list. `keys.test.ts` adds `beforeAll(migrate)`, which it needs because an unknown key now ends in a D1 read. `vitest.config.ts` adds a test-only `founder` key. No assertion was removed or loosened. For a house key or `e2e`, `mayActOn` reduces to the old rule plus `owner === null`, and every page that exists today has `owner = NULL`. The smoke has one added step plus its failing case, and nothing else changed.
5. **Only `founder` makes accounts and keys; a new key appears in no other answer or log** — holds. `isFounder` checks `principal.label === "founder"` first in all three capabilities (`capabilities.ts:754-825`). Every other caller gets `not_found "no such route"`, the same answer as an unknown route.

## Adversarial checks
I wrote these probes as a throwaway test file, `workers/api/test/zz-probe.test.ts`, ran it in workerd, and then moved it out to `$TMPDIR/…/scratchpad/spectral-plane/T-0061/`. All 5 probes passed.
- **Person A against person B.** B used A's real `takedownId` to put back A's taken-down page: `404` over HTTP, and `not_found` over MCP. The same call from a house key, `e2e` and `founder` also got `404`, and the viewer still answered "not found" until A put the page back. B's restore (`fromVersion`) and B's read of a version got `404`. B's `wait_for_state`, and a made-up `tasks/get` taskId `w1.<A's id>.0.<now>` from B, from a house key and from `e2e`, all got `completed` with `not_found` and no slot data. A's own taskId returned the slot. A house key adding a preview image to A's page got `404`.
- **Person against house and e2e pages.** Lookup by link, state read and MCP take-down all got `not_found`. The person's list was empty.
- **Viewer.** `workers/api/src/view.ts` is unchanged in the diff. `viewArtifact` served a person's live page by its link to a guest, and stopped serving it while the page was down.
- **authenticate.** A key held both by a `KEY_AGENT_X` secret and in `account_keys` resolved to `agent:x` / `key-secret`, and the DB lookup was never called. A legacy-list label shaped `user:<A's id>` is a house principal with no `account`, so it cannot reach A's pages. A lookup that throws makes `authenticate` reject; it never resolves to another identity. HTTP with D1 failing on the lookup gives `500 {"error":{"code":"internal"}}`, and a secret key still gives `200` (the secrets are checked first). An unknown key with D1 healthy still gives `401`. A key row whose account is missing cannot be inserted: D1 enforces the foreign key (`FOREIGN KEY constraint failed`).
- **Founder-only.** Founder revoking A's `keyId` through B's account id: `404` over HTTP and MCP, and A's key still works. The founder key sent with `Origin` or `Sec-Fetch-Site` got `404` with no `"key"` in the body. A person's key making a key for its own account: `404` over HTTP, `isError` over MCP.
- **Key generation.** `newLinkId()+newLinkId()` uses 52 Crockford base32 characters from `crypto.getRandomValues`, with an unbiased mask: about 260 bits. It matches `^[A-Za-z0-9]{32,128}$` and is not a 64-hex bare fingerprint. Only `sha256Hex(key)` is stored (`capabilities.ts:190,209`). `log-guard.ts` allows only closed-set records, and the account routes call no `logEvent`. PostHog receives only `user:<uuid>` (`flags.ts:126`).
- **Migration.** `0006_accounts.sql` only creates tables and an index and adds a nullable column. Old code inserts without `owner`, which gives a house page, and never names the new tables.

## Feature flags (what a person's key can do in production)
`flagDistinctId` sends `user:<account id>` to PostHog. The only targeting `scripts/agent-flags target` accepts is `e2e|agent:NAME` (`scripts/agent-flags:91`), so a person can be switched on only with `rollout 100`, which switches the flag on for everyone.

**Not flagged** (works for a person's key whatever PostHog answers): publish, get, lookup, list, read, take down, put back, read state, whoami.

**Flagged:**
- `spectral-state`: the smoke requires it on for everyone (README line 282), so `set_state` works for a person.
- `spectral-revise`, `spectral-preview-images` and `spectral-wait`: a person's key works only if the flag is rolled out to everyone. If the flag is on only for named labels, the person gets `404 "… switched off right now"`. Every flag is off while PostHog fails.

Criterion 1's "updates it" is therefore proven in tests with flags on. In production it depends on `spectral-revise` being at 100%, which I cannot see. This is not a code defect. The founder should check the rollout before handing out a key.

## Blocking issues
None.

## Suggestions
1. **Rollback floor.** Once any account owns a page, going back by hand or by revert to code from before T-0061 lets every house key list, revise and take down person pages: the old `mayActOn` and list query ignore `owner`. Person keys would get `401`. The pipeline's automatic rollback stays inside one run, before any account exists, so it is safe. Document a rollback floor like the one for images (`workers/api/README.md` "Deploy").
2. **README is stale.** `workers/api/README.md:255` ("What PostHog receives") still lists only `agent:<name>`/`e2e`/`guest`, and line 263 says any other label is `guest`. Both should name `user:<account id>`.
3. **Leaked error text over MCP (existing behaviour).** A D1 error thrown during the key lookup reaches the MCP caller as the tool's error text (my probe got `"d1 down"`). HTTP returns a generic `500`. The text holds no key, but a fixed message would be tidier.
4. **Route existence shows.** A body over the transport cap on `POST /v1/accounts` gets `413 too_large` from any caller, where an unknown route gets `404`. This only shows that the route exists, and the README documents it anyway.
5. **No proof in production yet.** As `result.md` says, nothing has been checked in production with a real account. After merge, the founder should make one throwaway account and run criterion 1 by hand.

## What I ran
- `npx vitest run --project workers` → 16 files, 559 passed
- `npx vitest run --project smoke` → 45 passed
- `npx vitest run --project view` → 395 passed
- `npx tsc --noEmit -p .` → clean
- My 5 probe tests (above) → all passed. The file was removed from the worktree.

## Not checked
- PostHog flag rollouts.
- Production D1 foreign-key behaviour, beyond what workerd's local D1 shows.
- The real deploy and smoke against speck.page: no request was sent to production or Cloudflare.

## Re-check of df12aec (2026-12-13)
I first reviewed 05c3e72. That head failed CI at `scripts/deploy-guard`, which refuses hex escapes in Worker sources (`/[^\x20-\x7e]/` at `capabilities.ts:768`). I had not run deploy-guard. df12aec changes only two things, and I re-checked both:
- **The character class.** It is now `/[^ -~]/`. A probe in node over all 65,536 UTF-16 code units, plus an emoji, a tab and normal names, found 0 differences from the old class, so the same key names are accepted and refused.
- **The README paragraph.** It adds "Rollback floor for accounts" to `workers/api/README.md`, which was my suggestion 1. It is accurate: before this task, `mayActOn` and the list query ignored `artifacts.owner`, and the run that first deploys accounts makes no account.

Commands run:
- `scripts/deploy-guard && scripts/infra-guard` → `deploy-guard: ok (2 wrangler config(s))`, `infra-guard: ok`
- `npx vitest run --project workers` → 16 files, 559 passed

The verdict is unchanged.
