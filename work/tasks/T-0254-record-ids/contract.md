---
id: T-0254
title: "Record the IDs of the two custom-domain DNS records"
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-017, AP-025]
risk: boundary
---

# T-0254: record the IDs of the two custom-domain DNS records

## Objective

The founder merged #307 (T-0247). The `infra` run on main for that merge (run 51446772064, commit 33a74c1) planned exactly two creates and applied them: `Apply complete! Resources: 2 added, 0 changed, 0 destroyed.` Its log names the records it created:

- `cloudflare_dns_record.domains_wildcard`: `Creation complete … [id=1651e72919fa60fa0e9013c48a86abdd]`
- `cloudflare_dns_record.origin`: `Creation complete … [id=57ead1e853f7abc3378eff82e39e9e81]`

The state now holds IDs the inventory lacks, so every later `infra` run is rejected until they are recorded (`infra/MANUAL.md`, "Recording a record's ID"). **These two IDs are approved as import targets (FDN-022) by this contract**, for exactly these two resources in zone `1f1f3c43f6985ef5408b3439a07d11b3`.

## Scope

Follow `infra/MANUAL.md`, "Recording a record's ID", steps 1 to 4, for both records, and nothing else:

1. `infra/inventory.json`: replace `"pending": true` with `"import_id": "<zone>/<id>", "state_id": "<id>"` for each, leaving `identity` as it is.
2. `scripts/infra-gate`: add the two `cloudflare_dns_record.<label>=<zone>/<id>` lines inside `APPROVED_IMPORTS`.
3. Regenerate: `scripts/infra-guard --dns infra/inventory.json >infra/dns.tf` (adds the `import` blocks). The only differences in `dns.tf` must be the two new `import` blocks.
4. Check: `scripts/infra-guard`, `scripts/infra-validate`, `tofu fmt -check`, `bash scripts/infra-guard.test.sh`, `bash scripts/infra-gate.test.sh` (this session's `rm` wrapper makes the latter fail locally for an unrelated reason: run it in a scratch copy where the real `rm` is reachable, as T-0247 did, and say so), and update the test files only if their expected counts or messages change because nothing is pending any more; list each change.
5. `infra/MANUAL.md`: the sentence "still to do for `origin` and `domains_wildcard`" becomes done (T-0254), and the DNS table / "Custom domains" step 1 say the records exist. No other wording.
6. Verify the two IDs yourself against the run's log (`gh api repos/Danwakeem/spectral-plane/actions/jobs/158977803932/logs`, REST, read only): the label-to-ID mapping must not be swapped (the wildcard CNAME is `domains_wildcard`; the `AAAA` is `origin`).

Agents run only `tofu fmt -check`, `tofu init -backend=false` and `tofu validate`. No plan, no apply, no call to Cloudflare.

## Acceptance criteria

1. The diff is exactly: two inventory entries, two `APPROVED_IMPORTS` lines, two `import` blocks in `dns.tf`, the MANUAL sentences, test expectations that had to change, and the task folder.
2. All checks in scope 4 pass.
3. With a synthetic state holding the two records under these IDs and a plan of all `["no-op"]`, `scripts/infra-gate` accepts; with the IDs swapped between the two labels, or a third import, it rejects.

## Threat model

- A wrong or swapped ID makes the next run try to import the wrong record: the gate's rule that an import must be a no-op rejects it before apply, and the record pins (name, type, content, proxied) hold. Nothing is deleted by this change (`prevent_destroy`).
- No new record, route, token or product.

## Budget / stopping condition

Stop and report if regenerating `dns.tf` changes anything but the two import blocks, or if the log's IDs differ from the ones above.

Review rounds: 1
