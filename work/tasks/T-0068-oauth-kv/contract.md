---
id: T-0068
title: A KV namespace for OAuth, created by OpenTofu in CI (R-0011 task 1)
status: in-review
objective: INIT-003
assignee: worker
reviewer: reviewer
aps: [AP-003, AP-014, AP-017, AP-025]
risk: boundary
---

## Objective
OAuth for connectors (R-0011, founder decisions FDN-046 "OAuth: A" and "O: all as recommended" on 2026-12-13, so O1: A) stores its grants and tokens in a Workers KV namespace. This task makes CI able to create exactly that one namespace, `spectral-oauth-prod`, and nothing else new. It is R-0011 §10 "Task 1"; read `docs/research/R-0011-oauth-for-connectors.md` §7 and §10 and `work/tasks/T-0067-oauth-design/verification.md` "Could not verify". No Worker code changes here and nothing binds the namespace yet.

The founder has approved this new cloud resource (AP-025) on the design's finding that it costs nothing at our size. The founder adds the permission *Workers KV Storage: Edit* to the CI token `spectral-iac-apply` before this merges; the executive confirms that before merging.

## Scope
- `infra/kv.tf`: one KV namespace, title `spectral-oauth-prod`, in the account the Workers use, protected from destroy as the other resources are. The resource type name in R-0011 (`cloudflare_workers_kv_namespace`) is inferred: confirm it against the provider version pinned in `infra/versions.tf` and its lock file with the commands agents may run (`tofu fmt -check`, `tofu init -backend=false`, `tofu validate`; use `scripts/infra-install-tofu` as CI does). If the registry cannot be reached from this session, say so, and rely on CI's validate in `work-check.yml`.
- `scripts/infra-guard` and `scripts/infra-gate`: learn this one resource type, with the same strictness as the existing types: exactly this namespace by title may be created; any other KV namespace, any change or destroy of it, and any other new resource type still fail. Follow the gate's existing rule for a resource that is in the configuration but not yet in the state (how `app.speck.page` or the DNS records were first applied; read the gate and `infra/MANUAL.md` to find the pattern) and extend it; do not invent a second mechanism (AP-003).
- `infra/inventory.json` and the listing checks (`r0a`, `r0b`): whatever the existing pattern needs so that the run that creates the namespace passes the gate, and so that the next run finds it and passes too. If the namespace's ID can only be recorded after it exists, say exactly which follow-up change records it and make the gate pass in the meantime without weakening it for anything else.
- `infra/MANUAL.md`: the namespace, why it exists, the token permission the founder added, the rollback floor from R-0011 §7, and how to remove it by hand if OAuth is abandoned.
- Tests where `AGENTS.md`'s table puts script tests: the gate and guard's own test scripts get the main path (this create is allowed) and the refusals (another KV namespace, a destroy, a rename).
- Out: `wrangler.jsonc`, any Worker code, the library, `.github/workflows/**` (if the workflow itself must change for the listing step, stop and report what and why), governance files. Run no `tofu plan` or `apply`, and create nothing in Cloudflare.

## Threat model
- CI's token gains a permission. The gate must keep CI from using it for anything but creating this one namespace: no other namespace, no delete, no change to an existing one.
- A failed or partial infra run must leave production as it was: the Workers, DNS and the existing state are not touched by this change.
- Nothing secret is written to the plan, the inventory or the manual.

## Acceptance criteria
1. `scripts/infra-guard`, `tofu fmt -check` and (where the registry is reachable, otherwise in CI) `tofu validate` pass with the new file.
2. The gate's tests show: a plan that creates only `spectral-oauth-prod` passes; a plan that creates a second namespace, renames or destroys this one, or creates any other new type fails; every existing gate and guard test still passes with no assertion weakened.
3. After merge (checked by the executive): the infra run on `main` creates `spectral-oauth-prod` and nothing else, and a second run changes nothing. The namespace's ID is then recorded where the design says (inventory and manual), by this task's stated follow-up if it cannot be known before.
4. `shellcheck scripts/*` and each changed script's `scripts/NAME.test.sh` pass.

## Budget / stopping condition
About 90 tool steps. If the gate cannot allow this one create without a general loosening, or the workflow file must change, stop and report the options.
Review rounds: 0
