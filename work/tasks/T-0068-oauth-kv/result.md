---
task: T-0068
author: worker
---

## Summary
CI can now create exactly one new cloud resource: the Workers KV namespace `spectral-oauth-prod` (R-0011 §7 and §10 task 1). Nothing was applied, planned or created; no Worker code, `wrangler.jsonc` or workflow changed. The namespace is not bound by anything yet.

- `infra/kv.tf` (new, generated): `cloudflare_workers_kv_namespace.oauth`, `account_id` of the Workers' account, `title = "spectral-oauth-prod"`, `prevent_destroy`. No `import` block while pending.
- `infra/inventory.json`: `cloudflare_workers_kv_namespace.oauth` as `pending: true` with its identity (account, title). This is the existing "pending create" pattern of the DNS records (T-0023/T-0025), not a new mechanism.
- `scripts/infra-guard`: `kv.tf` joins the allowed files; `--kv INVENTORY` prints the file the inventory requires (as `--workers` and `--dns`); `kv.tf` must equal it exactly and every namespace needs `prevent_destroy`; the inventory must hold exactly the one approved namespace (`KV_NAMESPACES`: address `oauth`, title `spectral-oauth-prod`); `resource` blocks may be Workers, DNS records or this type. Any other resource, data or module block still fails.
- `scripts/infra-gate`:
  - Schema: the type knows identity `account_id` and `title`; the title must start with `spectral-`.
  - Approval: `APPROVED_KV` (outside the approved-imports block, like `APPROVED_RECORDS`) pins the one address and title. A second address, or the same address with another title, is `[approved] ... not the approved KV namespace`. The account is the approved account as for everything else.
  - Plan rules: unchanged rules 1 to 5 and 7 apply as they are (create only if pending, no destroy or replace, identity equal, no state moves). Rule 6 gains a branch: a pending create needs a listing for the same account that includes the namespaces, and none may have this title (compared ASCII-case-insensitively). A recorded namespace must be visible in the listing (`[r0b] the listing lacks the existing KV namespace`).
  - Listing: optional `kv_namespaces: [{id, title}]`, strictly shaped, no id twice; titles of other namespaces may be any non-empty text. `r0b` lists `accounts/<account>/storage/kv/namespaces` (paginated, with the existing completeness checks) only when the inventory has a namespace.
- `infra/MANUAL.md`: new section "KV namespace for OAuth": what and why, cost, the token permission, first run, the follow-up that records the ID (four steps), recovery, the R-0011 §7 rollback floor and removal by hand. The token table and step 4 note the added permission.

## Resource type name
Confirmed. `cloudflare_workers_kv_namespace` with `account_id`, `title` and `lifecycle { prevent_destroy }` passes `tofu validate` against cloudflare/cloudflare 5.29.0 (the locked provider, installed from the registry by `tofu init -backend=false` in this session). A control with a misspelt type fails with "does not support resource type". `registry.opentofu.org` was reachable. `scripts/infra-install-tofu` is CI-only (it needs `RUNNER_TEMP` and `GITHUB_PATH`) and refused to run here, as designed; `/usr/local/bin/tofu` was already OpenTofu v1.13.11, the pinned version.

## What happens on the infra runs
1. **First run after merge** (the merge changes `infra/` and `scripts/infra-*`, so it triggers): `r0a` passes (no import block, pending). `r0b` lists Workers, DNS and now the KV namespaces. Plan: the three DNS records and two Workers `no-op`, one create of `cloudflare_workers_kv_namespace.oauth`. The gate passes (rule 6 finds no namespace with that title) and the apply creates it. If the token lacks the KV permission, `r0b` fails at the listing, before the plan is applied, and nothing changes.
2. **Second run, before the follow-up:** rejected before any apply, `[state] "cloudflare_workers_kv_namespace.oauth" in state does not match an inventory state_id`. This is the existing behaviour for a created-but-unrecorded resource (as the DNS records after 2026-12-07); the gate is not loosened to avoid it. Production is untouched. Any merge touching `infra/`, `scripts/infra-*` or the workflow before the follow-up merges will fail this way.
3. **Follow-up, then the next run:** the follow-up records the ID, and the run on its merge imports the namespace (an import block for an address already in state) and shows every resource `no-op`. That is the run that "changes nothing". This ordering (the second run needs the follow-up) differs from the contract's wording "a second run changes nothing", which holds only once the ID is recorded.

## The follow-up that records the ID
A small task (suggest `T-0068b` or the start of R-0011 task 2, which needs the ID for `wrangler.jsonc` anyway). Its contract names the ID as an approved import target (FDN-022). The executive reads the ID from Cloudflare (KV namespaces list, or the `Creation complete … [id=…]` line of the first run's `apply` log). Steps, as in `infra/MANUAL.md`: inventory entry `pending: true` becomes `import_id` (`<account>/<id>`) and `state_id`; one line `cloudflare_workers_kv_namespace.oauth=<account>/<id>` in `APPROVED_IMPORTS`; `scripts/infra-guard --kv infra/inventory.json >infra/kv.tf`; then the guard and both test scripts. `infra-guard.test.sh` rehearses this with a made-up ID. The manual's "ID recorded: not yet" line is for that follow-up to change.

## What the founder must do before merge
Add **Workers KV Storage: Edit** (account) to the token `spectral-iac-apply` (Manage Account, Account API Tokens, Edit). The executive confirms before merging. Without it the first run fails at `r0b`, harmlessly.

## Acceptance criteria
1. `scripts/infra-guard`: ok. `tofu fmt -check` and `tofu validate` (via `scripts/infra-validate`): pass, real provider.
2. `infra-gate.test.sh` (new cases in a "T-0068" block): a plan creating only `spectral-oauth-prod` passes (and the summary prints one create, no values); it fails for a title already in the listing, an unlisted namespace set, a second namespace (in the plan only, and in the inventory too, and with the approved title), another title or account in the plan, an unknown title, destroy, replace (both orders), rename (update), state move, recreate of a recorded one, an unapproved ID, a namespace in state before the follow-up, and a listing that cannot see the recorded namespace. Listing schema cases (6 malformed shapes) and `r0b` cases are included. `infra-guard.test.sh`: 160 pass, 0 fail (kv.tf edits, a second namespace, a namespace in workers.tf, `cloudflare_workers_kv`, missing `kv.tf`, inventory and `kv.tf` changed together, the follow-up rehearsal).
3. After merge: for the executive (above).
4. `shellcheck scripts/*` clean.

## Checks run (all in this worktree)
- `scripts/infra-guard`: ok. `scripts/deploy-guard`: ok. `bash scripts/deploy-guard.test.sh`: 540 pass.
- `shellcheck scripts/*`: no findings.
- `bash scripts/infra-guard.test.sh`: 160 passed, 0 failed.
- `bash scripts/infra-gate.test.sh`: 551 passed, **216 failed, all because this sandbox's `rm` is a guard wrapper**: the suite's stub-only PATH symlinks `command -v rm`, which here is the wrapper, so every `r0b` test fails with `rm: command not found`. At HEAD (before my change) the same suite fails 214 the same way. Every failure outside that cause was checked and fixed. I did not work around the wrapper. The 5 new `r0b` KV tests are among the 216, so **they were not run here and will run in CI**. I checked the real `r0b` path by hand instead, with a stub `curl` on the normal PATH: it wrote a listing with `kv_namespaces` (a title with a space was accepted). `scripts/infra-gate` is otherwise fully exercised (all plan, schema, approval and listing cases pass).
- `scripts/infra-validate` (`tofu fmt -check -diff`, `init -backend=false -lockfile=readonly`, `validate`): ok. `tofu plan`, `apply` and `import` were not run; nothing reached Cloudflare.
- `scripts/work-check lint`: ok.
- `scripts/agent-artifact.test.sh`: not run (known sandbox failure).

## Existing tests changed
- `infra-guard.test.sh`: the fixture copies `kv.tf`, regenerates it, and now sets the KV entry pending too (the same treatment as the DNS records) so no test depends on a recorded ID. "a coordinated change of account" also changes the pending KV entry's account (the old filter would have given it an `import_id` and failed the schema first); the assertion is unchanged. Nothing else was edited.
- `infra-gate.test.sh`: the test copy's fake approved imports gain the KV address; `edit` passes one more jq argument (`$kv`); the stub `curl` routes the KV listing; the last test (the committed gate, inventory and HCL) now also plans the one KV create and lists `kv_namespaces: []`, and asserts 4 creates (3 DNS records, 1 namespace) where it asserted 3. Without that, the committed inventory would have been "in the inventory but not in the plan". No assertion was removed or loosened.

## Limitations and notes
- The "resource type not allowed" message in `infra-guard` now continues "... (only cloudflare_worker and cloudflare_dns_record) and the one cloudflare_workers_kv_namespace", keeping the text the existing tests match.
- The listing's namespace titles are compared as text; a title the API returns in another form than `spectral-oauth-prod` cannot collide by accident, and one that differs only in ASCII case is treated as a collision.
- Nothing was pushed, deployed or sent to GitHub or Cloudflare.
