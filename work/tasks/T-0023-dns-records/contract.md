---
id: T-0023
title: Declare the speck.page anti-spoofing DNS records in OpenTofu
status: in-progress
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-007, AP-017, AP-024, AP-025]
---

## Objective
CI creates exactly three DNS records in `speck.page` that tell mail servers the domain neither sends nor receives email: a null MX, SPF `v=spf1 -all`, and DMARC `p=reject`.

## Rationale
R-0003 Task D includes the anti-spoofing records, and FDN-018 puts them in OpenTofu. This is the first time CI creates a resource, so it is also the first real use of the gate's pending-create path.

## Relevant decisions
- FDN-018 to FDN-020: OpenTofu, applied only by CI through `scripts/infra-gate`, with state in R2. Agents run only `tofu fmt -check`, `tofu init -backend=false` and `tofu validate`.
- FDN-022 (2026-12-06): the executive may approve Spectral Plane's own targets in the gate's pinned list. **Approved here:** zone `speck.page`, ID `1f1f3c43f6985ef5408b3439a07d11b3`, in account "speck - prod" (executive API read, 2026-12-06). No other zone.
- R-0004 §8.4 (rules, R0b, pending entries) and §8.5 (guard). The only new resource type is `cloudflare_dns_record`, which R-0004 already allows.
- FDN-018 decision 8: the Custom Domain and its DNS record stay outside IaC. On 2026-12-06 the zone's only record was that read-only, proxied `AAAA` at `speck.page`. Never manage or change it.
- AP-017: tests that fail on the defect. AP-025: agents don't provision; CI applies the reviewed change.

## Scope
1. The three `cloudflare_dns_record` resources, with `prevent_destroy`, as `pending` inventory entries: `MX` at `speck.page` (RFC 7505 null MX: priority 0, target `.`), `TXT` at `speck.page`, and `TXT` at `_dmarc.speck.page`. Check the provider docs for how 5.29.0 expects the null MX target and TXT quoting, so that a later plan shows no drift.
2. `infra-gate`: add the zone to `APPROVED_ZONES`. `infra-guard`: allow `cloudflare_dns_record` with a required shape, so that only these three records, with exactly these contents, pass.
3. Tests for the guard and the gate, including: another zone; another name, type or content; a record that would replace the Custom Domain's `AAAA`; and a collision in the live listing. Confirm that a listing shaped like the real one, with its existing `AAAA` row, passes the gate's listing schema.
4. `infra/MANUAL.md` and R-0004: describe the records. `MANUAL.md` still says it is unverified whether the Custom Domain survives a deploy: it did, on 2026-12-06 (deploy runs 47694703093 and 47707145621).
5. Prepare the follow-up: after the first apply, each new record's ID has to replace `pending` in the inventory, with an `import` block and an approved import ID. Until that merges, every infra run is rejected by design. Document the exact edit. The executive reads the IDs from Cloudflare and supplies them.

## Non-goals
No Custom Domain, `www`, DMARC reporting address, DKIM, CAA or other record. No change to the token, the workflow's steps or the Workers. No governance files.

## Acceptance criteria
1. `tofu fmt -check`, `init -backend=false`, `validate`, the guard, the gate tests and `scripts/ci-local` pass, and CI is green.
2. Synthetic plans show that the gate passes exactly these three creates in change mode with both Workers no-op, and rejects each case in scope item 3.
3. Planting a defect in each new guard or gate rule makes a test fail.
4. `result.md` says what only the real run can confirm, and what happens if the apply creates some of the records and then fails: how to see it, and how to recover without deleting anything.
5. **After merge:** the infra run creates 3 records, with 0 changed and 0 destroyed, and public DNS answers with the three values. After the follow-up PR, the next run is all no-op.

## Dependencies
None to start. **Do not merge until the executive says so:** it is coordinating a publish-key rotation, during which nothing may deploy.

## Reviewer definition of done
Check the new rules, **and** give `scripts/infra-gate`'s listing validation an independent look. T-0021's last fix (merged in #37: ASCII-only listing strings, no case-insensitive matching) was checked only by the executive, and this task is the first to rely on it. Blocking: any way to create, change or delete a record other than these three, any collision the gate misses, or tests that don't fail on the defect.

## Budget / stopping condition
One PR, then the small follow-up PR. At most three review rounds (LES-007). Stop and report if the provider can't express the null MX, or if a criterion needs a denied command or a credential.

## Changes
none
