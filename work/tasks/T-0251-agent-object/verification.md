---
task: T-0251
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: bdd2696fd17538768e597313699e5bd683d4895e
verdict: pass
---

# T-0251 verification

All six acceptance criteria hold. Nothing blocks. The open risk is one the contract already names, the deploy token's right to create the namespace, and Cloudflare's page makes it larger than `result.md` says (suggestion 1). If it goes wrong before the upload is accepted, production is not touched.

Re-confirmed after the rebase onto `33a74c1` (T-0247, T-0249, T-0250): `git range-diff` shows the commits unchanged from `8beb39f`, the API bundle still differs from `main`'s only by the empty class, and check, guard (604), workers (1879), `log-guard` and the dry run pass; the counts further down are from the first review.

Re-confirmed after the second rebase, onto `0bb4ad8` (T-0254, DNS record IDs only): `git range-diff` shows the commits unchanged, and `deploy-guard`, `infra-guard` and `npm run check` pass; the test projects were not run again.

## Blocking findings

None.

## Suggestions (none needs another round)

1. **The token may well be refused, and the result leaves out the sentence that says why.** Cloudflare's [authorization page](https://developers.cloudflare.com/workers/authorization/) says of Editor: "Cannot create or delete resources." The same page says Editor is enough to deploy an existing Worker. Neither page says which rule a namespace made by a migration falls under. `result.md` says "I expect it is [covered]" without quoting the first sentence. Treat it as open, and have the founder at hand when merging.
2. **`infra/MANUAL.md` does not cover what follows a token refusal.** Production is unchanged, but every later deploy of `main` stops at the same place until the token is changed or this commit is reverted. In that one case a revert is safe, because no class exists; the manual's "Do not revert" is written for the case where the class is live. The way to tell them apart: the `rollback` step says `api: unchanged on …` when no new version went live.
3. **The guard does not see `unsafe.bindings`.** A binding `{"type":"durable_object_namespace", …}` under `unsafe` is accepted on both Workers' configs. It cannot create a class or choose the paid backend (`unsafe.metadata.migrations` is refused), and nobody writes it by accident. Refusing `unsafe` altogether would be one line.
4. **The static test can be passed by** `const { exports } = ctx`, or by a name put together at run time. The test's comment admits the second. It catches the ordinary mistake, which is what it is for.

## What I checked

**Config form** (Cloudflare's pages read 2026-12-23).
- The binding and `{"tag":"v1","new_sqlite_classes":["AgentChat"]}` are the documented form, character for character apart from the names.
- The worker's statements about `exports` are right: it is preferred "for new Workers"; `migrations` "remains fully supported for existing Workers"; the move to `exports` needs no data migration; after it, "subsequent deploys cannot return to the legacy `migrations` array". `migrations` keeps the choice open.
- The permanent choices are sound. SQLite is the only backend on Free. A tag need only be unique within the Worker. The class can be renamed later by a migration; the binding name is ordinary config.
- Wrangler 4.176.0 accepts the real config in a dry run and lists `env.AGENT_CHAT (AgentChat)  Durable Object`.

**Only an empty class.** I bundled the merge-base and this head in the same directory and compared them, ignoring the bundler's number suffixes. The whole difference is the `DurableObject` import, `var AgentChat = class extends DurableObject {}` and one more name in the exports. The default handler and `ViewResolver` are unchanged.

**Cost.**
- Free offers only SQLite-backed objects, and past a limit operations fail. Charges are for requests, duration and storage, and an object nobody calls has none. The pricing page does not say in words that an empty namespace is free; that follows from what it bills.
- The key-value backend is Paid only, and since July 2026 only for accounts that already have such a namespace.

**Guard, tried on a scratch copy.**
- Refused on the API: `new_classes` alone or beside the right key; another tag; a second migration (empty, new, deleted, renamed, transferred); a second binding; `script_name`; `code_update_strategy`; `durable_objects` as `{}` or with no bindings; anything under `env.*` or `previews`; `exports` in place of `migrations`, beside it, or empty; `unsafe.metadata.migrations`; line and block comments; a trailing comma; a duplicate `migrations` key with the bad one last.
- Refused on the viewer: `{}`, `[]`, `exports`, under `env.*`, and a binding to `spectral-api`'s class.
- Accepted, harmless: the same keys in another order; a duplicate key with the good one last (for a duplicated `durable_objects`, wrangler also used the last).
- Accepted, see suggestion 3: `unsafe.bindings`.

**Diff.** It holds criterion 5's list plus the four fixture lines and the guard-test fixture. The fixture line is needed: without it in `api-entry.mjs`, `log-guard` fails with "Your Worker depends on the following Durable Objects, which are not exported in your entrypoint file". The fixtures are test-only. The guard-test change drops keys from a copy that stands for a third config, as it already did for `assets`.

**The deploy** (`deploy.yml`, `deploy-rollback`, `fresh`, wrangler 4.176.0's source).

| Statement | |
| --- | --- |
| The API's `wrangler deploy`, not the `migrate` step, sends the migration, and it goes before the viewer's | verified, source |
| If that upload is refused, the viewer's deploy does not run, and `rollback` finds both Workers unchanged | verified, source; that Cloudflare applies nothing on a refusal rests on its page calling migrations atomic |
| If the smoke fails, the viewer goes back, the API's rollback is refused, the script prints `FAIL: api` and exits 1 | script and wrangler verified; the refusal is documented, its text not seen |
| New API with previous viewer works | verified: the API's bundle differs only by the class, so the RPC between them is the same |
| A re-run does not apply the migration again | verified, source (`getMigrationsToUpload` finds tag `v1`) |

The failure path is a half rollback, but a loud one, and what is served does not change. It does not meet the contract's stopping condition.

**Merge preconditions.** Both are right. The reason is now concrete: `main` has moved by T-0249 and T-0250, and T-0250 changes product code. Its deploy succeeded (run 51436963384, 2026-12-23 21:00 UTC), so the first precondition holds as of this review.

**With today's `main`.** I merged `d9f3c89` into a scratch copy: no conflict; `npm run check`, the guard and the dry run pass; workers 1879, view 475, smoke 55; `log-guard`, `browse-react` and `signed-in-changes-react` pass.

**Docs.** `infra/MANUAL.md` and `workers/api/README.md` say what is true, apart from the gap in suggestion 2.

## Checks run at the reviewed commit

In a scratch clone with `npm ci` (wrangler 4.176.0), because the worktree has no wrangler of its own. Node 22.23.5, not the 26 in `.nvmrc`; CI covers that.

- `npm run build:app`, `npm run check`, `scripts/deploy-guard` (2 configs), `shellcheck` on the guard and its test: clean.
- `deploy-guard.test.sh` 604 passed, 0 failed; `shadowing.test.sh` 50 passed.
- workers 74 files, 1871 tests; view 18 files, 475; smoke 1 file, 55.
- Whole browser suite: 40 files, 368 passed, 3 skipped; `log-guard` also alone.

## Not verified until the real deploy

- Whether the token may create the namespace, and the error if not.
- The first creation itself, and the text of Cloudflare's refusal to roll back across it.
