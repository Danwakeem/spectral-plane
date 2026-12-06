---
task: T-0023
author: worker
---

## Summary

OpenTofu now declares the three anti-spoofing records for `speck.page` as `pending` creates. Nothing has been applied: CI applies them when this merges, and **the merge waits for the executive** (contract, "Dependencies").

| Address (`cloudflare_dns_record.…`) | Name | Type | `content` |
| --- | --- | --- | --- |
| `null_mx` | `speck.page` | MX, `priority = 0` | `.` |
| `spf` | `speck.page` | TXT | `"v=spf1 -all"` (quotes included) |
| `dmarc` | `_dmarc.speck.page` | TXT | `"v=DMARC1; p=reject"` (quotes included) |

All three have `ttl = 1`, `proxied = false` and `prevent_destroy`.

Files:

- `infra/dns.tf` (new), `infra/inventory.json`: the records and their `pending` entries.
- `scripts/infra-guard`: allows `cloudflare_dns_record`; the inventory must hold exactly these three, and `dns.tf` must equal what the guard generates (new `--dns` option).
- `scripts/infra-gate`: approves the zone `1f1f3c43f6985ef5408b3439a07d11b3` and pins the records.
- `scripts/infra-gate.test.sh`, `scripts/infra-guard.test.sh`.
- `infra/MANUAL.md`, `docs/research/R-0004-infrastructure-as-code.md` (revision 5).

Two gate rules go slightly beyond scope item 2, so please check them:

- **Record values.** Inventory identity is zone, name and type, so the existing gate would have passed any content. Criterion 2 needs it to reject that, so the gate now pins each record's `content`, `priority`, `ttl`, `proxied` and `data` in the plan, for any action.
- **Rule 6.** A CNAME or NS record at the name now counts as a collision, not only a record of the same type.

This narrows R-0004's required-pass fixture P2: a content update still passes, but only towards the approved value.

## Acceptance criteria

1. **Checks pass.** `scripts/ci-local` passed on head `49580d3` (output below). CI status is on the PR.
2. **Synthetic plans.** In `infra-gate.test.sh`, "T-0023 three creates with both Workers no-op" passes: exactly 3 `create` and 2 `no-op` rows. A last test runs the **committed** gate and inventory against a plan built from the values in the committed `dns.tf`. For each record these are rejected:
   - another zone, name or type, both in the plan alone and agreed with the inventory;
   - another content, priority, TTL, proxy flag or `data`, or an unknown value, on create and on update;
   - the same name and type, or a CNAME or NS, already in the listing;
   - a fourth record;
   - an `AAAA` at the apex as a create; the existing `AAAA` as a no-op, update or delete; and a replacement or rewriting import of it under an approved address, including with `--allow-replace`.

   A listing answer shaped like the real zone (one read-only, proxied `AAAA`) goes through R0b and its listing schema, and the three creates then pass. The shape is from the contract and Cloudflare's documented response, not a captured response.
3. **Planted defects.** 28 mutations, 20 in the gate and 8 in the guard, each made its suite fail (`missed: 0`). They cover the zone approval, record approval (name, type), each pinned field, the unknown-value check, create-only scoping, each collision branch, each pinned value, the guard's three-record and type checks, `prevent_destroy`, the `dns.tf` comparison and import generation. The script was a scratch file and is not committed.
4. Below.
5. **After merge:** not yet checkable.

### What only the real run can confirm

- The API accepts a null MX (`.`, priority 0) and the quoted TXT values from provider 5.29.0.
- It returns them unchanged, so the run after the follow-up is all no-op. I read the provider source at tag v5.29.0: outside CNAME it compares `content` as an exact string, and it leaves a fully qualified `name` alone. How the API echoes the values is not in that source. If it differs, that run shows `["update"]`; the gate lets it pass because the target value is the approved one, so read the summary.
- The real plan has the shapes the synthetic ones assume: `after.priority` null for TXT, `after.data` null, and `proxied` and `ttl` known. If not, the gate rejects and nothing is applied.
- The DNS list answer carries `result_info.total_count` and only fully qualified names. If not, R0b fails closed.
- The token's DNS Edit permission is enough. It has never listed or written a record in CI.
- Public DNS answers: `dig +short MX speck.page`, `dig +short TXT speck.page`, `dig +short TXT _dmarc.speck.page`.

### If the apply creates some records and then fails

- **See it:** the `apply` step log shows `Creation complete … [id=…]` for what was made, then the error. The zone's record list confirms it. Later runs are rejected with `[state] … does not match an inventory state_id`.
- **Recover without deleting:** record the IDs of the created ones (follow-up below); leave the rest `pending`. The next run is a no-op for the first and creates the others.
- **Created but not saved to state:** the next run is rejected with `[rule6] … already exists`. The same ID recording makes the following run import it. If the import is rejected with `[rule3] an import must be a no-op`, the live record differs from `dns.tf`.

All three paths are tested with synthetic plans and written up in `infra/MANUAL.md`.

### The follow-up PR

The exact edit is in `infra/MANUAL.md`, "DNS records (managed by OpenTofu)": per record, `pending` becomes `import_id` and `state_id` in the inventory, one line is added to `APPROVED_IMPORTS`, and `scripts/infra-guard --dns infra/inventory.json >infra/dns.tf` adds the `import` blocks. The guard itself does not change. `infra-guard.test.sh` rehearses this with made-up IDs, for all three and for partial sets. **The executive supplies the three record IDs.** Every infra run between the first apply and that merge is rejected, by design.

## How to verify

```bash
scripts/infra-guard
bash scripts/infra-gate.test.sh
bash scripts/infra-guard.test.sh
(cd infra && tofu fmt -check && tofu init -backend=false -lockfile=readonly && tofu validate)
scripts/agent-git fetch origin && TMPDIR=/tmp scripts/ci-local   # short TMPDIR for the provider on macOS
```

Output of the last command (abridged):

```
head:       49580d3df63575898756d370ed30001f1417bbc3
infra-gate.test: 704 passed, 0 failed
infra-guard.test: 138 passed, 0 failed
shadowing.test: 50 passed, 0 failed
      Tests  713 passed (713)
      Tests  45 passed (45)
infra-guard: ok
Success! The configuration is valid.
PASS  1 lint (default bash)
PASS  2 tests (default bash)
N/A  3 lint and tests (/bin/bash 3.x)
PASS  4 shellcheck
PASS  5 contract-diff
PASS  6 deploy guard
PASS  7 node (npm ci, check, test)
PASS  8 workflow YAML
PASS  9 infra guard
PASS  10 OpenTofu (fmt, init -backend=false, validate)
ci-local: PASS
```

## Limitations and follow-ups

- The follow-up PR above.
- **Merge timing:** `scripts/fresh` skips an infra run if `main` has already moved on. If another PR merges right after this one, check that the run applied rather than skipped.
- `infra/MANUAL.md` setup step 3 still reads "Records confirmed: unknown": no founder confirmation date was ever recorded. I left it.
- The listing validation that the contract asks the reviewer to examine is unchanged by this task. The only change near it is rule 6's CNAME/NS branch.

## Proposals

none
