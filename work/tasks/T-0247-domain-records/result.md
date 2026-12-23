---
task: T-0247
author: worker
---

## Summary

Two proxied DNS records on `speck.page` in OpenTofu, and a "Custom domains" section in `infra/MANUAL.md` with the founder's $0 test. Nothing was planned or applied, and Cloudflare's API was not called. **The founder merges this pull request** (contract, Objective).

| Where | What |
| --- | --- |
| `infra/inventory.json` | `cloudflare_dns_record.origin` (`origin.speck.page` AAAA) and `.domains_wildcard` (`*.domains.speck.page` CNAME), both `pending` |
| `infra/dns.tf` | generated: `100::` and `origin.speck.page`, both proxied, TTL auto, `prevent_destroy` |
| `scripts/infra-guard` | the two records pinned; a record is DNS-only unless its pin says proxied |
| `scripts/infra-gate` | the same pins; the inventory schema accepts a leading `*.`. No new import target, zone, account or token permission |
| `scripts/infra-*.test.sh` | expected message and create counts (3 to 5) |
| `infra/MANUAL.md` | new section "Custom domains"; the DNS records section says five |

## Acceptance criteria

1. `tofu fmt -check`, `tofu init -backend=false`, `tofu validate`, `scripts/infra-validate`, `scripts/infra-guard`, `scripts/deploy-guard`, `infra-gate schema` and `r0a`, `shellcheck scripts/infra-*`: exit 0. `infra-guard.test.sh`: 160 passed. `infra-gate.test.sh`: 767 passed, with the note below.
2. `git diff origin/main -- 'infra/*.tf' infra/inventory.json` adds the two records and nothing else.
3. The MANUAL section has R-0027 §5 A steps 1 to 6 in order, B only as "not yet", the cost from §2 and the rollback rule marked for D4.
4. Nothing added but the `speck.page` zone id the inventory already holds. The domain in the steps is the made-up `yourdomain.com`.
5. `scripts/work-check lint` passes.

**Note on `infra-gate.test.sh` in this cloud session.** Run as it is, 216 checks fail with `rm: command not found`, the same ones before and after the change: the harness puts its own `rm` wrapper first on `PATH`, and the suite's stub-only `PATH` leaves it no real `rm` to call. All 767 pass in a scratch copy whose stub `PATH` also holds `/usr/bin/rm` behind the wrapper. CI has no wrapper.

## How to verify

```sh
(cd infra && tofu fmt -check && tofu init -backend=false && tofu validate)
scripts/infra-guard
bash scripts/infra-guard.test.sh && bash scripts/infra-gate.test.sh
scripts/work-check lint
```

## Limitations and follow-ups

- **After the merge, every later `infra` run is rejected** until a follow-up records the two record IDs (`[state] … does not match an inventory state_id`), as with the first three records. The executive reads the IDs from the `apply` log (or the zone), approves them (FDN-022) and follows `infra/MANUAL.md`, "Recording a record's ID".
- Not verified: that the provider plans these two creates with the pinned values (no `plan` is run here; the gate rejects anything else before the apply), and that Cloudflare accepts the records and the test steps as written.
- The gate fails closed if a record with either name and type, or a CNAME or NS at either name, is already in the zone.

## Proposals

`scripts/work-check pr` decides who merges from the config and `reviewer`, so it can say `merge: agent` for this task although its contract says the founder merges. Nothing was changed to alter that.
