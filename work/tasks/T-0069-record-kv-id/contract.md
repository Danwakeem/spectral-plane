---
id: T-0069
title: Record the OAuth KV namespace's ID so infrastructure runs pass again (follow-up to T-0068)
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-014, AP-017, AP-025]
risk: boundary
---

## Objective
The infra run on `main` at cb816ac created the KV namespace `spectral-oauth-prod` (T-0068, #108): the apply log says `cloudflare_workers_kv_namespace.oauth: Creation complete after 0s [id=0ddbd6a0328c41e991045bad17a77343]`, "1 added, 0 changed, 0 destroyed". Until its ID is recorded, every later `infra` run is refused before applying. This task records it, exactly as `infra/MANUAL.md`, "Recording its ID", describes.

**Approved import target (FDN-022, FDN-047):** `cloudflare_workers_kv_namespace.oauth` = `90528c07259eef641944362705203ac4/0ddbd6a0328c41e991045bad17a77343`. No other import, address or ID is approved by this contract.

## Scope
- The four steps in `infra/MANUAL.md` "Recording its ID" with that ID: `infra/inventory.json` (replace `pending: true` with `import_id` and `state_id`), one line in `APPROVED_IMPORTS` in `scripts/infra-gate`, regenerate `infra/kv.tf` with `scripts/infra-guard --kv infra/inventory.json`, and the manual (the ID, "ID recorded" set to done with the date 2026-12-13, and the first-run notes turned into what happened).
- The fix from T-0068's review, suggestion 1 (`work/tasks/T-0068-oauth-kv/verification.md`): the last test in `scripts/infra-gate.test.sh` rebuilds the inventory "as before the first apply" with a filter that only covers DNS entries; make it cover the KV entry as `scripts/infra-guard.test.sh` already does (`.identity.zone_id or .identity.title`), so the test still proves the committed gate passes the original creates. Correct the manual's follow-up steps if they would mislead the next person who adds a resource.
- Out: `wrangler.jsonc` and any Worker code (the next task binds the namespace), `.github/**`, governance files, any other gate or guard rule. Run no `tofu plan`, `apply` or `import`; contact Cloudflare for nothing.

## Threat model
- The gate must approve this one import of this one ID and nothing else; no rule is loosened.
- After this merges, the run on `main` must change nothing in Cloudflare: the namespace is already in the state, so the plan is all no-ops.

## Acceptance criteria
1. `scripts/infra-guard`, `scripts/infra-validate` (or `tofu fmt -check`, `init -backend=false`, `validate`), `bash scripts/infra-guard.test.sh` and `shellcheck scripts/*` pass. `bash scripts/infra-gate.test.sh` passes in CI (in this session's sandbox about 216 of its cases cannot run, for a reason unrelated to this change: see T-0068's verification; report the counts at HEAD and on `origin/main`).
2. The gate, given a plan of six no-ops with the namespace in the state and in the listing, passes; given a plan that would create, replace, rename or destroy the namespace, fails.
3. After merge (checked by the executive): the `infra` run on `main` passes and applies no change.

## Budget / stopping condition
About 40 tool steps. If the documented steps do not pass the guard and the gate as written, stop and report what differs.
Review rounds: 0
