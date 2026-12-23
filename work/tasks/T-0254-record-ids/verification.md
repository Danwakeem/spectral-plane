---
task: T-0254
reviewer: independent-review
model: claude-opus-5-6
reviewed_head: f9b54305d65cddf1f2d48075acaaa8e8bacb4cbb
verdict: pass
---

# T-0254: verification

## Blocking findings

None.

## Suggestions (none needs another round)

1. **`infra/MANUAL.md`, "Recording a record's ID", "never the `AAAA`" is stale.** `origin` is itself a managed `AAAA`. Better: "never the `AAAA` at `speck.page` itself". The recovery steps reuse this sentence. The worker reported it and left it, as contract scope 5 required.
2. **The same section says the executive reads the IDs from Cloudflare.** Here they came from the `apply` log, which also names the resource label, so a swap is harder. The section could name that as the first choice.
3. **The contract's threat model names the wrong rule for this case.** The records are already in the state, so the next run does not import them and the "import must be a no-op" rule does not come into play. A swapped ID is still rejected before apply, by `[rule4]` and `[state]`, or earlier by `[approved]` or `[r0a]`.

## What the next `infra` run does

The merge starts a run, because it changes `infra/` and `scripts/infra-gate`. Expected in its summary: `### infra-gate: PASS (change mode)`, eight rows, each `["no-op"]`, Import `no`, no changed attributes; then `Apply complete! Resources: 0 added, 0 changed, 0 destroyed.`

**A green run is not enough: read the table.** If Cloudflare returns a value in another form than `dns.tf` writes, the row shows `["update"]`. The gate **accepts** that when the value after the apply is the pinned one, and the run applies it. I saw it accept updates whose changed attribute was `content`, `proxied`, `settings` or `comment`. If `origin` or `domains_wildcard` shows `["update"]`, read "Changed attributes" and fix the written form in a follow-up (`infra/MANUAL.md` says the same). An update to a value that is not pinned, an update during an import, and a replacement are all rejected.

## What I checked

- **IDs, against the log** of job 158977803932 (run 51446772064, commit 33a74c1, success). `domains_wildcard` is `1651e72919fa60fa0e9013c48a86abdd` and `origin` is `57ead1e853f7abc3378eff82e39e9e81`. The gate table showed exactly two `["create"]` rows, and the log ends `2 added, 0 changed, 0 destroyed`. `import_id`, `state_id`, `APPROVED_IMPORTS` and the `import` blocks all have the right ID, label and zone.
- **The diff.** `dns.tf` regenerated from the inventory is byte-identical, and only the two `import` blocks are new. `infra-gate` gains two lines inside `APPROVED_IMPORTS`; no rule, `infra-guard` or test file changed. The form matches the three email records.
- **The committed gate on a synthetic state, plan and listing** built from the committed inventory:

| Case | Result |
| --- | --- |
| All `["no-op"]`, both in state | accepted |
| Both imported (missing from state) | accepted |
| IDs swapped in state and plan | rejected: `[rule4]`, `[state]` |
| IDs swapped in the inventory | rejected: `[approved]` |
| IDs swapped in the `import` blocks | rejected: `[r0a]` |
| Third import, in the plan / as a block | rejected: `[rule2]` / `[r0a]` |
| `["update"]` that ends at the pinned values | **accepted** |
| `["update"]` to another content | rejected: `[record]` |
| Import with `["update"]` | rejected: `[rule3]` |
| Replacement | rejected: `[rule1]` |
| The inventory now on `main`, both in state | rejected: `[state]` (why this change is needed) |

- **Commands.** Exit 0: `infra-guard`, `deploy-guard`, `infra-validate`, `tofu fmt -check`, `infra-gate schema`, `infra-gate r0a`, `shellcheck scripts/infra-gate`, `work-check lint`.
- **`infra-guard.test.sh`:** 160 passed, 0 failed.
- **`infra-gate.test.sh`, in place:** 551 passed, 216 failed, because this session's `rm` wrapper finds no real `rm` on the suite's stub-only `PATH` (`rm: command not found`). **In a scratch copy** with a second directory holding the real `rm` behind the wrapper on that `PATH`, and nothing else changed: 767 passed, 0 failed.
- **The changed MANUAL sentences** agree with the log.

## What I could not check

- The real state and what Cloudflare returns for the two records: no plan, apply or Cloudflare call is allowed here. Only the run after the merge shows that they read back as `["no-op"]`.
