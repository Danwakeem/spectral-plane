---
task: T-0068
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 55ae5b5a72cc6371b70b01d6147e4e1684b3b5d9
verdict: pass-with-notes
---

## Round 1 (2026-12-13), at 55ae5b5a72cc6371b70b01d6147e4e1684b3b5d9

Scope: `git diff origin/main..HEAD` (base f626a74, 9 files). Risk class `boundary`: CI's token gains *Workers KV Storage: Edit*, and the change edits the gate that limits what CI may do to production. I read the contract before `result.md`. Then I probed `scripts/infra-gate`, `scripts/infra-guard` and the `r0b` listing with crafted inputs, all in `$TMPDIR/spectral-plane/T-0068/`. I ran no `tofu plan`, `apply` or `import`, and contacted neither Cloudflare nor GitHub.

**No blocking issues.** The gate stays a gate. Only one new thing can pass it: a create of `cloudflare_workers_kv_namespace.oauth` with the title `spectral-oauth-prod` in the approved account. No existing rule for Workers or DNS records is skipped, widened or made conditional. One finding should be fixed before the follow-up task, though it is not blocking here (Suggestion 1): if the follow-up does exactly the four steps in `infra/MANUAL.md`, `scripts/infra-gate.test.sh` fails.

## Acceptance criteria

1. **Pass.** `scripts/infra-guard`: ok. `scripts/infra-validate` (`fmt -check`, `init -backend=false -lockfile=readonly`, `validate`): "Success! The configuration is valid." This ran against the real provider 5.29.0, so the type `cloudflare_workers_kv_namespace` is confirmed.
2. **Pass.** In my own probes, every refusal named in the contract fails for the right rule, and the one intended plan passes (details below). The existing gate and guard tests show no weakened assertion (see "Changed existing tests").
3. **For the executive after merge.** From the code, the first run creates only the namespace. The second run is rejected before the apply until the follow-up merges. The follow-up's run is all `no-op` and passes (rehearsed below).
4. **Pass.** `shellcheck scripts/*` is clean. `infra-guard.test.sh`: 160/0. `infra-gate.test.sh` runs everything except the `r0b` cases, which are listed under "Not run here".

## 1. The gate stays a gate (probes against the committed gate and inventory)

The fixtures were built from the committed `infra/inventory.json`. The state holds the five recorded resources. The plan has five `no-op`s with the pinned DNS values, plus one create. The listing holds the real Worker ids, the AAAA record at `speck.page` and `kv_namespaces`. The probe script is `$TMPDIR/spectral-plane/T-0068/probe.sh`: 47 of 47 cases came out as expected.

- **Passes:**
  - the intended plan (five no-ops plus the create), with `kv_namespaces` holding another namespace;
  - the same plan with `kv_namespaces: []`.
- **Fails, with the rule that rejected it:**
  - a second namespace at another address, in the plan only: `[rule2] address is not in the inventory`;
  - the same, in the plan and the inventory: `[approved] … not the approved KV namespace`;
  - the approved address with another title, in the plan only: `[rule5] after.title differs`; in the plan and the inventory: `[approved]`;
  - a title in `Spectral-OAuth-Prod` case: `[schema] … title lacks the spectral- prefix`. A title with a trailing space: `[approved]`. A leading space in the plan: `[rule5]`;
  - a create in another account, in the plan only: `[rule5] after.account_id differs`; in the plan and the inventory: `[schema] entries name more than one account`. An unknown account: `[rule5] … is unknown`;
  - destroy, replace in both orders, and `forget`: `[rule1]`. A rename by `update`: `[rule5] after.title differs`;
  - a create while the listing already holds the title, in the same case or another case: `[rule6] a KV namespace with this title already exists`;
  - a listing without `kv_namespaces`: `[rule6] KV namespaces were not listed`. A listing with `kv_namespaces: null`: `[listing]`;
  - the namespace under a module: `[rule2] address is not in the inventory`. With `module_address`: `[rule2] … module`. As a `data` read: `[rule1]`. In `data` mode: `[rule2] mode is not managed`;
  - a `moved` block (`previous_address`): `[rule2] state moves`;
  - an `import` of the pending namespace: `[rule3]`. Left out of the plan (a `removed` block): `[plan] … in the inventory but not in the plan`;
  - new types in the plan: `cloudflare_workers_kv`, `cloudflare_r2_bucket`, `cloudflare_d1_database`, `cloudflare_workers_secret`, `cloudflare_workers_route`, `cloudflare_worker_version`, `cloudflare_workers_custom_domain` and `cloudflare_account_token`. Each fails with `[rule2]`. `cloudflare_workers_kv` added to the inventory as well fails with `[schema] unknown address or resource type`;
  - riding along with the create: a Worker rename (`[rule5]`), a Worker delete (`[rule1]`), an SPF content change and `proxied: true` (`[record]`), and a DMARC replace (`[rule1]`).

## 2. Nothing existing was loosened

These are all the changes to the gate's rules:
- **Schema:** the new type has its identity attributes and the `spectral-` title prefix.
- **`APPROVAL`:** a new clause, only for `cloudflare_workers_kv_namespace.` addresses.
- **Listing shape:** `kv_namespaces` becomes an optional key, and it is strictly shaped when present.
- **Rule 6:** a new `elif` branch for the new type. The Worker branch, the DNS branch and the final Custom Domain branch are unchanged.
- **The new global check `[r0b] the listing lacks the existing KV namespace`.**

Nothing depends on whether the inventory has a KV entry, except whether `r0b` lists namespaces. The Worker and DNS completeness checks still run on every listing.

`APPROVED_KV` sits in the script, next to `APPROVED_RECORDS`. An inventory entry is approved only if its address and title equal `APPROVED_KV` exactly and its account is `APPROVED_ACCOUNT`. A recorded entry also needs its import id in `APPROVED_IMPORTS`. A PR that edits only `inventory.json` can therefore name nothing new. The guard also pins exactly one KV entry (`KV_NAMESPACES`) and the exact generated `kv.tf`.

## 3. The guard (`$TMPDIR/spectral-plane/T-0068/guard/r`, a `git archive` of HEAD)

The baseline is ok. Each of these fails:
- in `kv.tf`: another title, an extra resource, a `cloudflare_workers_kv` resource, a `data` block, a `module` block, an `import` block not backed by the inventory, a `moved` block, a `removed` block, and an indented `resource` line;
- `prevent_destroy` deleted, or set to `false`;
- another title in both the inventory and `kv.tf`: "the KV entries must be exactly the one approved namespace";
- a second namespace in the inventory, with `kv.tf` regenerated;
- a namespace declared in `workers.tf`;
- an extra `extra.tf` file: "infra/ holds only …";
- `kv.tf` missing.

## 4. The `r0b` listing

The step uses the same `list_all` as the Workers and DNS listings:
- **Requests:** GET only (no `-X` or data in any recorded call). The URL is `accounts/<inventory account>/storage/kv/namespaces?per_page=100&page=N`.
- **The token:** it goes in on stdin and is never printed. My stub token did not appear in the output or in the listing.

I ran it by hand with a stub `curl` in front of the normal PATH (`$TMPDIR/spectral-plane/T-0068/r0b`):
- **Listed:** two pages listed correctly (both namespaces). With `total_count` 0 the listing was `kv_namespaces: []`.
- **Rejected, with no listing written:**
  - a missing page;
  - `total_count` changing between pages;
  - a short empty page;
  - no `result`;
  - malformed JSON;
  - HTTP 403 and HTTP 500;
  - a row without a title, or with a `null` title (`[listing] … kv_namespaces`).

An account with more namespaces than one page holds is followed through up to 100 pages and must reach `total_count`. More than 100 pages is rejected.

## 5. The first run, the second run and the follow-up

- **First run:** the inventory entry is `pending` and `kv.tf` has no `import`, so `r0a` passes. The probe "intended plan" passes.
- **Second run, before the follow-up:** I put the namespace in the state with a `no-op`. It is rejected with `[state] "cloudflare_workers_kv_namespace.oauth" in state does not match an inventory state_id`. A refused run applies nothing, because the `apply` step follows `gate` in `infra.yml` and runs only if every earlier step passed.
- **A second namespace or a destroy:**
  - If the namespace is in the state, a create of the same address fails with `[rule6] the address already exists in state`, and a delete fails with `[rule1]`.
  - If the state were lost, `[rule6] a KV namespace with this title already exists` stops a second create.
  - Removing the configuration fails the guard (`kv.tf: missing`). Removing it from the plan fails with `[plan] … not in the plan`.
- **Follow-up rehearsal** (made-up ID `abcdef01…`, the manual's four steps in a copy): the guard is ok, `r0a` is ok, and the gate passes six `no-op`s. It also passes when the namespace shows `importing` (the case where the state was lost). A listing without the namespace is rejected (`[r0b] the listing lacks the existing KV namespace`), and a rename by `update` is rejected (`[rule5]`).

## 6. Tests

| Command | Result |
| --- | --- |
| `scripts/infra-guard` | ok |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `shellcheck scripts/*` | clean |
| `bash scripts/infra-guard.test.sh` | 160 passed, 0 failed |
| `bash scripts/infra-gate.test.sh` (HEAD) | 551 passed, 216 failed |
| `bash scripts/infra-gate.test.sh` (origin/main f626a74, temporary worktree, since removed) | 521 passed, **211** failed (`result.md` says 214) |
| `scripts/infra-validate` | ok, configuration valid |
| `scripts/work-check lint` | ok (65 tasks) |

**The sandbox failures.** I compared the FAIL lines of the two runs:
- All 211 failures on main also fail at HEAD.
- HEAD has exactly 5 more, all of them new T-0068 `r0b` cases.
- 214 of the 216 failures print `rm: command not found` or `[r0b] cannot remove an old listing`. The suite's stub-only PATH links `command -v rm`, which here is the session's `rm` guard, and the guard finds no real `rm` behind it.
- The other 2 are existing cases: "an empty DNS answer" and "a DMARC record found by R0b". They fail on main too, because they read the output of an earlier `r0b` run, which never got written.

The worker's cause is confirmed. Only the count for main differs: 211, not 214. I did not work around the `rm` guard.

**Not run here (check them in CI on the PR):**
- `T-0068 R0b cannot list namespaces`
- `T-0068 R0b is refused the namespaces`
- `T-0068 R0b lists the namespaces`
- `T-0068 R0b a namespace id twice`
- `T-0068 R0b asks for no namespaces when the inventory has none`

All the existing `r0b` cases (F33 and the R0b block) also cannot run here. My hand probes in §4 cover the same paths.

## Changed existing tests

- `infra-gate.test.sh`:
  - The fake `APPROVED_IMPORTS` gains the KV address, `edit` passes `$kv`, and the stub `curl` routes `storage/kv`. All three are fixture plumbing.
  - The last test plans the KV create as well. It now asserts 4 creates in total, plus exactly 3 DNS creates and exactly 1 KV create. Before, it asserted only 3 creates. This is **stricter, not weakened**. The committed inventory now holds a pending KV entry, so without that create the gate correctly rejects the plan with "in the inventory but not in the plan".
- `infra-guard.test.sh`:
  - The fixture also makes the KV entry pending and regenerates `kv.tf`.
  - "A coordinated change of account" also moves the pending KV entry's account, and its assertion is unchanged.
  - Both changes are intended.

## Suggestions (non-blocking)

1. **The documented follow-up breaks `infra-gate.test.sh`.** The last test turns the committed inventory back into "before the first apply" with `.[] |= if .identity.zone_id then {pending: true, identity} else . end`. This only covers entries that have a `zone_id`. Its comment says the test must hold "whether or not the ids have been recorded since". `infra-guard.test.sh` was updated to `.identity.zone_id or .identity.title`, but this test was not.
   - **Reproduction:** in a copy of HEAD, do the manual's four steps with a made-up ID, then run `bash scripts/infra-gate.test.sh`. It fails with `FAIL: the committed gate passes the three creates that infra/dns.tf declares, and the one that infra/kv.tf declares (exit 1)`. The KV create is for an address that is no longer pending, so `[rule6]` rejects it.
   - **Effect:** the follow-up's CI would fail. `test-scripts` runs the suites of changed scripts, and the follow-up changes `scripts/infra-gate`. Nothing reaches production. Fix it now (one jq clause), or add "update the last test of `infra-gate.test.sh`" to the follow-up's steps in `infra/MANUAL.md` and `result.md`.
2. **An in-place `update` of the recorded namespace passes the gate when the title is unchanged.** For example, a change to `supports_url_encoding` passes. This is the gate's existing policy for Workers (rule 1 allows `update`), so it is not new looseness. The contract does say "no change to an existing one". The provider's only updatable attribute is the title, which rule 5 pins, so I see no harm.
3. **`r0b`'s collision check compares titles ignoring case, but not whitespace.** An existing namespace titled `" spectral-oauth-prod"` would not count as a collision. Cloudflare would then either create a distinct namespace or refuse, so no resource is clobbered either way.
4. **`result.md` corrections:**
   - The count for main is 211, not 214.
   - "Every `r0b` test fails" also covers 2 DNS cases that depend on `r0b` output.
   - "The run on its merge imports the namespace" should say that the `import` block is a no-op for an address already in the state. The gate accepts both readings.
5. **`infra/MANUAL.md`** is accurate:
   - **Cost:** the figures match R-0011 §7. The $0 claim holds on either plan.
   - **The permission:** documented in step 4 and in the credentials table.
   - **First run, second run, recovery and removal:** consistent with the gate's code as probed.
   - **Rollback floor:** quoted from §7.
   - **Secrets and IDs:** no secret. The only ID added is the account ID, which is already public in `inventory.json` and the gate.

   Optional: the removal steps could note that `infra-guard`'s `FILES` list and the `kv.tf` checks must go too. "The KV rules" covers this implicitly.
