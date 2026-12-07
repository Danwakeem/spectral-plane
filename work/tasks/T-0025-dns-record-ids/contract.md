---
id: T-0025
title: Record the IDs of the three speck.page DNS records
status: in-progress
objective: INIT-003
assignee: worker
reviewer: none
aps: [AP-017, AP-025]
---

## Objective
The three DNS records that CI created in T-0023 are recorded by ID, so that infra runs pass again and change nothing.

## Rationale
T-0023 (#40, `372cb07`) created the records on 2026-12-07 (infra run 47910688723: 3 added, 0 changed, 0 destroyed). Until their IDs replace `pending`, the gate rejects every infra run by design.

## Relevant decisions
- FDN-022: the executive may approve Spectral Plane's own targets in the gate's pinned list, within approved scope and recorded in the task contract.
- **Approved here,** in zone `1f1f3c43f6985ef5408b3439a07d11b3`. The executive read them from the Cloudflare API on 2026-12-07, and they match the apply log:

  | Address | Record | ID |
  | --- | --- | --- |
  | `cloudflare_dns_record.null_mx` | MX `speck.page`, priority 0, `.` | `5ad1fa2e07d011a7ef43b9c51a654bc1` |
  | `cloudflare_dns_record.spf` | TXT `speck.page`, `"v=spf1 -all"` | `987bbd4fa38e53b7fc86bee476c800b0` |
  | `cloudflare_dns_record.dmarc` | TXT `_dmarc.speck.page`, `"v=DMARC1; p=reject"` | `a7fbc740c6434044a669783093ea8d3c` |

- The Custom Domain's `AAAA` record is **not** approved and stays outside IaC (FDN-018 decision 8).
- `reviewer: none`: this is the edit documented in `infra/MANUAL.md`, which T-0023's reviewer ran in advance with fake IDs for every subset of the records. The executive checks the diff before merge.

## Scope
1. The documented edit: the inventory entries, the approved import list in `scripts/infra-gate`, and the `import` blocks in `infra/dns.tf`.
2. The two suggestions from T-0023's round 2 review: a no-op test for a listing without the zone, and telling people to confirm that a record is really gone before recreating it by hand.
3. `infra/MANUAL.md`: the records exist (created 2026-12-07).

## Non-goals
No other rule, record or resource change.

## Acceptance criteria
1. The guard, `r0a`, both suites and `scripts/ci-local` pass, and CI is green.
2. The diff contains exactly the three approved IDs and no others.
3. **After merge:** the infra run passes in change mode with all five resources `["no-op"]`, and 0 added, 0 changed, 0 destroyed. An `["update"]` means the written form needs fixing: report it.

## Dependencies
T-0023 (merged).

## Budget / stopping condition
One small PR. Stop and report if the run plans anything other than no-ops.

## Changes
none
