---
task: T-0069
author: worker
---

## Summary
Recorded the OAuth KV namespace's ID, exactly as `infra/MANUAL.md` "Recording its ID" describes, with the one ID the contract approves: `cloudflare_workers_kv_namespace.oauth` = `90528c07259eef641944362705203ac4/0ddbd6a0328c41e991045bad17a77343`. No other ID, address or rule was touched; nothing was planned, applied, imported or sent to Cloudflare. No change to `.github/**`, `wrangler.jsonc`, Worker code or governance files.

- `infra/inventory.json`: `pending: true` replaced by `import_id` (`<account>/<id>`) and `state_id` (`<id>`); identity unchanged.
- `scripts/infra-gate`: one line in `APPROVED_IMPORTS`, `cloudflare_workers_kv_namespace.oauth=<account>/<id>`. No rule changed.
- `infra/kv.tf`: regenerated with `scripts/infra-guard --kv infra/inventory.json`; the only difference is the added `import` block.
- `scripts/infra-gate.test.sh`: T-0068 suggestion 1: the last test's inventory filter is now `if .identity.zone_id or .identity.title` (as in `infra-guard.test.sh`), so it turns the recorded namespace back into a pending create and still proves the committed gate passes the original four creates.
- `infra/MANUAL.md`: the ID, "ID recorded" is `2026-12-13 (T-0069)`, the first-run notes now say what happened, and the follow-up steps say that no test needs editing (the two suites make recorded entries pending themselves). Step 4 no longer says to put the ID in this section (done here).

## Existing tests changed
Only the one filter in the last test of `scripts/infra-gate.test.sh`, as the contract names. It widens which entries the test resets to `pending`; the assertions (4 creates: 3 DNS, 1 namespace) are unchanged, and no rule or assertion was loosened. Without it the test fails after the ID is recorded (verified by T-0068's review).

## Checks (in this worktree)
- `scripts/infra-guard`: ok. `scripts/deploy-guard`: ok (2 wrangler configs).
- `scripts/infra-validate` (`tofu fmt -check`, `init -backend=false`, `validate`): ok.
- `shellcheck scripts/*`: no findings.
- `bash scripts/infra-guard.test.sh`: 160 passed, 0 failed.
- `bash scripts/infra-gate.test.sh`: 551 passed, 216 failed. The same counts at the parent commit with my changes stashed, and `origin/main` (cb816ac) has the same code under `scripts/`. 214 failures show `rm: command not found` (`[r0b] cannot remove an old listing`, the sandbox's `rm` wrapper); the other 2 are the DNS cases that read `r0b`'s output (`cp: cannot stat .../r0b.json`, same cause). No failure has another cause. The last test, "the committed gate passes the three creates that infra/dns.tf declares, and the one that infra/kv.tf declares", is not among the failures: it passes at HEAD. These counts differ in nothing from T-0068's own result (which said 214 at its base; its review corrected that to 211 plus 2 dependent DNS cases plus the 5 new r0b KV tests); r0b-dependent cases run in CI.
- `scripts/work-check lint`: ok.

## Acceptance criterion 2, rehearsed by hand
Crafted plan, state and listing JSON built from the committed inventory and `dns.tf` the way the gate's tests build them (scratch in `$TMPDIR/spectral-plane/T-0069/reh/`), run with `scripts/infra-gate plan`:

| Case | Exit | Reason |
| --- | --- | --- |
| six no-ops, namespace in state and in listing | 0 (pass) | |
| namespace `create` | 1 | `[rule6] create for an address that is not pending`, `the address already exists in state` |
| namespace `delete` | 1 | `[rule1] actions ["delete"] are not allowed` |
| namespace `delete,create` and `create,delete` (replace) | 1 | `[rule1] ... not allowed` |
| namespace no-op but title changed (rename) | 1 | `[rule5] after.title differs from the inventory identity` |
| six no-ops, namespace missing from the listing | 1 | `[r0b] the listing lacks the existing KV namespace` |
| `create` with the namespace absent from state | 1 | `[rule6] create for an address that is not pending`, `a KV namespace with this title already exists` |
| namespace `update` with before equal to after | 0 (pass) | existing policy, see below |

## Notes and differences from the contract
- Nothing differs from the contract. The documented steps passed the guard and the gate as written.
- An `["update"]` of the recorded namespace whose before and after are identical passes the gate. This is the gate's existing policy for in-place updates (rule 1; T-0068 review suggestion 2); rule 5 pins the only updatable attribute, the title. I did not change it (out of scope, and the contract forbids touching other rules).
- Not done by me: acceptance criterion 3 (the `infra` run on `main` after merge applies no change) is the executive's to check.
