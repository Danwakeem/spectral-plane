---
task: T-0069
reviewer: reviewer
model: claude-opus-5-5
reviewed_head: 52b6c8419cf48605dd32bc7c55ef67ce76b838d6
verdict: pass-with-notes
---

## Round 1 (2026-12-13), at 52b6c8419cf48605dd32bc7c55ef67ce76b838d6

**Scope:** `git diff origin/main..HEAD`, with base cb816ac, which includes T-0068. The diff touches 7 files and the risk class is `boundary`. I read the contract before `result.md`.

**How I probed:** I probed the committed gate with crafted plan, state and listing JSON in `$TMPDIR/spectral-plane/T-0069/probe`. I ran no `tofu plan`, `apply` or `import`, and contacted neither Cloudflare nor GitHub.

**No blocking issues.** The diff contains only what the contract allows:
- the four documented steps;
- the one test-filter fix;
- the manual.

The gate approves exactly the one import the contract names and nothing else. No gate or guard rule changed.

## Acceptance criteria

1. **Pass.** Every command in the table under "Commands" passed, except `bash scripts/infra-gate.test.sh`. That suite's 216 failures are all the sandbox's `rm` kind; see "The gate's test suite".
2. **Pass.** The probes below show six no-ops passing, and a create, replace, rename or destroy of the namespace failing.
3. **For the executive after merge.** From the code, the run is all no-op. The namespace's `import` block is a no-op for an address already in the state, and the gate accepts it either with or without `importing`.

## The diff is the documented steps and nothing else

- **`scripts/infra-gate`:** one line in `APPROVED_IMPORTS`, which is exactly `cloudflare_workers_kv_namespace.oauth=90528c07259eef641944362705203ac4/0ddbd6a0328c41e991045bad17a77343`. No other line in the script changed.
- **`infra/inventory.json`:** `pending: true` is replaced by `import_id` = the same `<account>/<id>` and `state_id` = `0ddbd6a0328c41e991045bad17a77343`. The identity is unchanged.
- **`infra/kv.tf`:** identical to what `scripts/infra-guard --kv infra/inventory.json` prints (`diff` is empty). The only addition is the `import` block.
- **`scripts/infra-gate.test.sh`:** one line changed, the last test's filter, which is now `.identity.zone_id or .identity.title`. That test's assertions are unchanged: 4 creates in total, exactly 3 DNS records and exactly 1 namespace. The change only widens which recorded entries the test turns back into "before the first apply". This is the fix from T-0068's review, Suggestion 1.
- **Nothing else changed:** no change under `.github/**`, `wrangler.jsonc`, `workers/` or the governance files. `scripts/` and `infra/` on origin/main are identical to T-0068's reviewed head 55ae5b5.

## Probes of the committed gate

The fixtures were built from the committed inventory. The state holds all six resources, with the pinned DNS values. The plan has six `no-op`s. The listing holds the real Worker ids, the AAAA record at `speck.page`, and `kv_namespaces` with another namespace plus `{id: 0ddbd6a0…, title: spectral-oauth-prod}`.

| Case | Result |
| --- | --- |
| six no-ops | **PASS** |
| the namespace as a no-op import (`importing.id` = the approved id) | **PASS** |
| import with another id | REJECT `[rule3] importing.id is not the inventory import_id` |
| create (in state), and create (state lacks it) | REJECT `[rule6] create for an address that is not pending` |
| delete | REJECT `[rule1] actions ["delete"]` |
| replace, both orders | REJECT `[rule1]` |
| rename by `update` | REJECT `[rule5] after.title differs from the inventory identity` |
| listing without the namespace; listing without `kv_namespaces`; same title with another id | REJECT `[r0b] the listing lacks the existing KV namespace spectral-oauth-prod` |
| state holds another id at the address | REJECT `[state] … does not match an inventory state_id` |
| a second namespace created | REJECT `[rule2] address is not in the inventory` |

`scripts/infra-gate r0a infra/inventory.json infra` and `schema` are ok.

## Commands

| Command | Result |
| --- | --- |
| `scripts/infra-guard` | ok |
| `scripts/deploy-guard` | ok (2 wrangler configs) |
| `scripts/infra-validate` | ok |
| `shellcheck scripts/*` | clean |
| `bash scripts/infra-guard.test.sh` | 160 passed, 0 failed |
| `bash scripts/infra-gate.test.sh` | 551 passed, 216 failed |
| `scripts/work-check lint` | ok |

## The gate's test suite

The 216 failing cases are exactly the same as at T-0068's head in the same sandbox (`diff` of the FAIL lines is empty):
- **214** print `rm: command not found` or `[r0b] cannot remove an old listing`. The tests link `rm` into a PATH of stubs only. In this sandbox `rm` is the session's guard, which finds no real `rm` behind it there.
- **The other 2,** "an empty DNS answer" and "a DMARC record found by R0b", read the output of an earlier `r0b` run that could not be written. The cause is the same.

**No failure has another cause.** The last test, "the committed gate passes the three creates … and the one that infra/kv.tf declares", passes here. "Approved list differs from the inventory" passes too. The `r0b` cases run only in CI.

## Suggestions (non-blocking)

1. **`infra/MANUAL.md`, "First run after merge":** this bullet is still in the future tense ("the plan shows exactly one create … the apply creates the namespace"). The contract asked for the first-run notes to be turned into what happened. The "Recording its ID" bullet now records the run and the ID, so nothing is wrong, but a one-line past-tense note would finish it. For example: "the run on cb816ac created it, 1 added, 0 changed, 0 destroyed".
2. **The rest of the manual is accurate:**
   - It gives the ID, the account and the date.
   - It explains why the import block is a no-op.
   - The note that no test needs editing is now true, since both suites turn recorded entries back to pending.
   - It holds no secret. A KV namespace ID is an identifier, not a credential, and it goes into `wrangler.jsonc` in the next task anyway.
3. **Carried over from T-0068 Suggestion 2, unchanged:** an in-place `update` of the namespace that keeps the title passes the gate. This is the existing rule-1 policy.
