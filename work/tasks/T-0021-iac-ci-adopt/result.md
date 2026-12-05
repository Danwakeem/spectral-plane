---
task: T-0021
author: worker
---

## Summary

`infra/` now declares `spectral-api` and `spectral-view` (existence only) with permanent `import` blocks. `.github/workflows/infra.yml` plans, gates and applies on pushes to `main`. Nothing has been planned or applied, no Cloudflare API was called, and no resource was created.

**Do not merge** until the founder has done the setup in `infra/MANUAL.md` and the executive confirms the `infra` environment exists. The merge itself triggers the first run.

Files:

| File | Change |
| --- | --- |
| `infra/versions.tf`, `workers.tf`, `inventory.json`, `.terraform.lock.hcl` | new: configuration, imports, inventory, lock |
| `scripts/infra-guard`, `infra-gate`, `infra-preflight`, `infra-install-tofu` | new |
| `scripts/infra-guard.test.sh`, `infra-gate.test.sh` | new |
| `.github/workflows/infra.yml` | new |
| `.github/workflows/work-check.yml` | installs the pinned OpenTofu |
| `scripts/ci-local` | steps 9 (`infra-guard`) and 10 (`fmt`, `init -backend=false`, `validate`) |
| `scripts/deploy-guard` | applies `infra-guard`'s workflow rule |
| `scripts/infra-drift-github` and its test | checks both environments |
| `docs/research/R-0004-infrastructure-as-code.md` | revision 4 |
| `infra/MANUAL.md`, `work/README.md`, `.gitignore` | docs; ignore `.terraform/` |
| `contract.md` | the executive's "Changes" note (committed as received) and the status line |

## Review round 1 (fail at `bfd82b8`) and fixes

| Finding | Fix | Evidence |
| --- | --- | --- |
| **B1** inventory and HCL changed together could cause an unintended import read | `scripts/infra-gate` pins the approved account ID and each `ADDRESS=import_id` (and zone IDs: none yet) between `APPROVED-BEGIN`/`END`. The schema check, so R0a, R0b, the plan gate and `infra-guard`, rejects anything else. R0b sends no request for an unapproved account. | Matched-but-unapproved fixtures in both suites (coordinated Worker ID, swapped addresses, account, zone); a test that the committed list equals the committed inventory |
| **B2** adoption passed with an unknown `after.id` | Rule 3 needs a known `after.id` equal to `state_id` for **every** import, including the change-mode import after a partial adoption | Unknown, absent and null fixtures in both modes |
| **B3** repeated pages passed R0b | Every listed object needs an ID, IDs must be distinct, and `total_count` must not change between pages | The reviewer's same-page-twice case, a one-item overlap, a changing total, a missing ID |
| **B4** known `after.id` of an existing object untested | Isolated change-mode `no-op` and `update` assertions | The reviewer's mutation now fails them |
| **B5** DNS Write before the record confirmation | `MANUAL.md` setup step 3 confirms the `speck.page` records before step 4 creates the token; R-0004 §4.2 and §8.3 match | read |

Also: unrelated Worker names replaced by made-up ones in tests and `MANUAL.md` (the contract note is left as it is); `work-check` timeout raised from 10 to 15 minutes; R-0004 states the R2 estimate's assumption and the lock and empty-state evidence; `MANUAL.md` says a passphrase reset needs a complete import inventory.

The pinned list is a second copy in the same repository: it makes a target change a separate, visible diff, not one that review cannot miss.

## Review round 2 (fail at `d4c316f`) and fix

One finding remained, **B3**: distinct IDs did not prove that every row could be compared, so a row with no name or type counted as proof of absence. Fixed as a class (LES-005):

- **One strict schema** in `scripts/infra-gate`, applied by R0b before it writes a listing and by the gate before it reads one. Required: the approved `account_id`; at least one Worker row, exactly `{id, name}`, with distinct IDs; per zone, rows exactly `{name, type}`; optionally `domains` rows, exactly `{hostname}`. Every value is present, of the right type, non-empty and without blanks. Unknown keys and shapes reject.
- **Unusable values** are refused too: a DNS name not fully qualified within `speck.page` (a relative `www` would never collide) and a lower-case type. Worker names and hostnames now compare after `ascii_downcase`. Inventory DNS types must be upper case.
- **Listed IDs** must be printable: a blank one had passed the pagination check.

Generated tests in `scripts/infra-gate.test.sh`:

| Set | Count | At |
| --- | ---: | --- |
| each listing field (10) × missing, null, number, boolean, array, object, empty, blank | 80 | gate. Two are not shape faults and are asserted as such: an unlisted zone is rejected by rule 6, and `domains` may be absent. |
| extra keys, rows of other shapes, unusable values | 16 | gate |
| each API field the listing is built from (`id`, `name`, DNS `id`, `name`, `type`) × the same 8 | 40 | R0b |
| each envelope field (`success`, `result`, `result_info`, `total_count`) × 8, Worker and DNS answers | 64 | R0b |
| other malformed rows and results | 7 | R0b |
| the reviewer's 12 variants | 12 | R0b **and** gate |
| well-formed controls: unchanged data passes; four collisions pass R0b and are rejected by rule 6 | 6 | both |

`account_id`, `dns` and the zone keys are made by R0b itself, not read from the API, and R0b does not list Custom Domains, so those variants exist at the gate only. A rejected R0b leaves no listing, which the gate refuses.

The reviewer's own diagnostic suite, run against the fixed gate: all 12 variants fail at R0b and the 3 controls reach the gate. Its older fixtures give four listing rows one ID, which the schema now rejects; with only that line changed it reports 179 passed, 0 failed.

Writing these found one bug in my first attempt: a jq parameter named `keys` shadowed the builtin, so the exact-key check always passed. The extra-key tests caught it.

Planted defects (`infra-gate.test`, failures out of 421): R0b skips the schema 38; gate skips it 107; extra keys accepted 3; account not compared 8; empty Worker list 1; repeated ID 1; Worker id 7; Worker name 24; record name 27; record type 25; zone key 1; DNS rows 63; hostname 7; blank listed ID 1; B1 9; B2 8; B3 round 1 2; B4 2; F1 2; F12 3; F24 5; F33 4. None survives.

Also from the review: `MANUAL.md` now distinguishes targeted lookups from the account-wide name listing.

## Round 3 (final, fail at `da9f3fb`): executive disposition and fix

B3 stayed open: the listing patterns used jq's `test(…; "i")`, which folds Unicode, so `ſpectral-new` and `_dmarc.specK.page` (Kelvin sign) passed the schema, while rule 6's `ascii_downcase` left them unchanged and never matched them. The executive settled it with a narrow fix and no fourth review round, so **this change has had no independent review**.

- Every listing string the schema checks is first held to printable ASCII (code points 33–126) without any pattern.
- `"i"` is gone. Names are matched as explicit ASCII classes against the `ascii_downcase`d value, which is what rule 6 compares. Types and zone IDs are matched as they are, as they are compared as they are.
- Tests: the reviewer's two fixtures at R0b and the gate; `ſ`, U+212A, `ı`, `İ`, U+212B in 3 Worker-name and 5 DNS-name positions each at both stages, and in ids, types, hostnames, zone keys and the account id; mixed-case ASCII controls that still collide under rule 6.
- On jq 1.7.1, only `ſ` and U+212A were actually accepted by the old matcher. The cases for the other three are regression coverage, not reproductions.

| Check (`infra-gate.test`, 551 checks) | Result |
| --- | --- |
| fixed gate | 551 passed |
| the original matcher (`da9f3fb`) | 33 failed, including all four reviewer-fixture assertions |
| `"i"` back and the code-point guard removed | 39 failed |
| `"i"` back, guard kept | 3 failed (lower-case type, upper-case zone ID); **Unicode cases still pass, because the guard alone rejects them** |
| guard removed, no `"i"` | 12 failed |
| the reviewer's round 3 augmented suite against the fixed gate | 431 passed, 0 failed |

The inventory's own identity values are repository data and were not part of this fix: a Worker name there is checked only for its `spectral-` prefix. A later task that adds pending Workers could hold it to the same ASCII rule.

## H1 spike

- No `CLOUDFLARE_*`, `CF_*` or `TF_*` variable was set. The only matching names were `AWS_DEFAULT_REGION` and `AWS_REGION` (regions, not credentials). `~/.terraform.d` exists; I did not look inside it.
- `tofu init -backend=false` succeeded. It **needs the network**: it downloaded the provider (about 200 MB unpacked) from the public registry, signed by key `C76001609EE3B136`, and created the lock file.
- `tofu validate` succeeded, also with the `key_provider` block left empty and no passphrase.
- `~> 5.29` first resolved to **5.30.0**. R-0004's facts were checked on 5.29.0, so I locked **5.29.0**: I initialised once with the constraint `5.29.0`, restored `~> 5.29`, and **edited the lock file's `constraints` line by hand** (init did not rewrite it). `init -lockfile=readonly` accepts it.
- The lock file's `h1:` and `zh:` hashes came from a macOS `init`. Whether Linux accepts it read-only is shown by this PR's CI (step 10).
- **I could not read the OpenTofu version directly** (`tofu version` is denied). The Homebrew symlink points into `Cellar/opentofu/1.13.11`, and `validate` passes with `required_version = "1.13.11"`.

## Acceptance criteria

1. **Credential-free checks.** `ci-local` steps 9 and 10, and step 2 for the gate tests. Local output below; PR CI runs the same script.
2. **Gate fixtures.** F1–F33 and P1–P6 are named assertions in `scripts/infra-gate.test.sh` (F30 needs the Custom Domain type, which the gate knows and the guard forbids). Each rejection asserts its own rule tag. Also covered: mode from empty, absent-resource and populated states; unreadable states; `sst-state` and four made-up unrelated Workers as import IDs, addresses, names and live objects. Missing secrets are covered in `infra-guard.test.sh`. Planted defects are below.
   - **Fixtures are synthetic**, and run against a copy of the gate whose approved list holds fake IDs. Assumed until the first real plan: `resource_changes` includes no-ops; the shapes of `importing.id`, `after.id`, identity attributes and `after_unknown`; `tofu show -json` of an absent state printing only `format_version`; and the Cloudflare list answers carrying `result_info.total_count`.
3. **Guard rejections.** `scripts/infra-guard.test.sh` covers a second workflow running OpenTofu, non-R2 and unencrypted backends, disallowed types, missing or short `ignore_changes`, a missing prefix, and config/inventory mismatches.
4. **Workflow.** `infra-guard` holds the whole file byte for byte (comments aside), so each property is fixed: `apply` takes only `$RUNNER_TEMP/plan.tfplan`; every step after `fresh` has only the freshness condition, so any earlier failure stops it; no `always()`, `continue-on-error`, input or dispatch; the action is pinned to a commit and OpenTofu to a SHA-256; secrets are only the six `infra` ones. The plan output is discarded and nothing is uploaded. `deploy-guard` passes.
5. **R-0004 revision 4:** §4.2 (credentials and the MCP server), §4.3 (reach and leak table; the state token's bucket scope is **verified as a capability** from Cloudflare's docs and **inferred** for the actual token), §4.4, §5, §8.1, §8.3, §8.4 adaptations, §8.5, §8.6. §9 is kept as the historical recommendation with superseded items marked.
6. **`infra/MANUAL.md`:** steps 0–6, each with its purpose, then a drift check, rotation and recovery. See the limitation on dashboard labels.
7. **First-run checklist:** below.

### Where I departed from R-0004

Listed in R-0004 §8.4 and §8.5. All are stricter except two that FDN-019 or the contract require: R0b runs after `plan`, and `scripts/fresh` replaces the clean-tree check. The guard compares against a required shape and allows only `cloudflare_worker` (not yet DNS records). The gate keeps `--allow-replace`, but the workflow never passes it.

### Choices to check

- **C1 is Workers Metadata Read-Only, not "Workers Scripts Read".** Cloudflare maps the latter to Content Read-Only, which reads every Worker's source, including unrelated ones. Sufficiency is unconfirmed (checklist).
- **Token expiry 90 days** for both (R-0004 had 30 days for the old local model).

## How to verify

```sh
scripts/agent-git fetch origin && scripts/ci-local
bash scripts/infra-gate.test.sh
bash scripts/infra-guard.test.sh
bash scripts/infra-drift-github.test.sh
bash scripts/infra-guard
(cd infra && tofu fmt -check && tofu init -backend=false -lockfile=readonly && tofu validate)
```

Planting a defect: copy `scripts/infra-gate`, edit the copy, and run `INFRA_GATE=/path/to/copy bash scripts/infra-gate.test.sh`.

## Test output

`scripts/ci-local` at `78c4689585e3e7ac714cd7fc58fbb92a2f9e3545` (post-round-3 fix; only this file changed after it):

```text
base:       25889e05d1fb1337c4caaaf367d5e28c8e1f6409
agent-flags.test: 432 passed, 0 failed
agent-identity tests: 203 checks passed, 0 failed
ci-local tests: 160 checks passed, 0 failed
deploy-guard.test: 417 passed, 0 failed
deploy-preflight.test: 10 passed, 0 failed
deploy-rollback.test: 32 passed, 0 failed
fresh.test: 8 passed, 0 failed
infra-drift-github.test: 114 passed, 0 failed
infra-gate.test: 551 passed, 0 failed
infra-guard.test: 108 passed, 0 failed
shadowing.test: 50 passed, 0 failed
vendor-sdk.test: 60 passed, 0 failed
work-check tests: 168 checks passed, 0 failed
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

Planted defects as run at round 1 (`infra-gate.test` then had 179 checks; passed/failed):

| Defect | Result | Failing assertions |
| --- | --- | --- |
| no approved-list check (B1) | 170/9 | the approved-list cases, including the matched-but-unapproved import |
| unknown imported ID accepted (B2) | 171/8 | adopt and change-mode imports with no known ID |
| overlapping pages accepted (B3) | 177/2 | same page twice; overlap by one |
| change-mode `after.id` check removed (B4) | 177/2 | `no-op` and `update` whose `after.id` alone is foreign |
| F1: delete allowed | 177/2 | F1, F27 |
| F12: no adopt-mode rule | 176/3 | F12 (the gate printed PASS), F13, F14 |
| F24: R0a ignores the ID | 174/5 | F24 for `sst-state` and the four made-up names |
| F33: failed listing read as empty | 169/10 | F33 and the R0b answer cases |

## Only the first real CI run can confirm (record after merge)

- [ ] `import_id` is `<account_id>/<worker_id>` and `state_id` is the bare Worker ID (`importing.id`, `after.id`) — §8.4 criterion 7. Both are from provider docs and source, **unconfirmed**.
- [ ] The adopt plan is exactly `["no-op"]` for both Workers with this `ignore_changes` list. A diff on `name`, `account_id` or another attribute fails the run safely.
- [ ] Workers **Metadata Read-Only** is enough to import, refresh and list `/accounts/{id}/workers/workers`.
- [ ] That list answers with `result_info.total_count` (**optional** in Cloudflare's docs; without it the run fails closed), without overlapping pages, and with the same IDs as the inventory.
- [ ] R2 works with the backend settings and `use_lockfile`.
- [ ] `tofu show -json` on the empty remote state is accepted as adopt mode.
- [ ] The encryption merge through `TF_ENCRYPTION` works for `init`, `show`, `plan` and `apply`.
- [ ] A second run is change mode with all no-op.

Each failure stops before `apply`, except a failure during `apply` itself, which can leave one Worker imported; the next run is then change mode and imports the other as a no-op.

## Limitations and follow-ups

- `infra.yml` itself has never run. PR CI checks its shape and YAML only.
- Dashboard labels in `MANUAL.md` come from Cloudflare's docs, not a live dashboard.
- The OpenTofu checksum is from the release's `SHA256SUMS`; that file's signature was not verified.
- **Skipped runs are not retried:** if `main` moves to a commit outside the workflow's paths before a run starts, that infra change waits for the next one.
- **Later DNS creates:** after a create, every run is rejected until a PR records the new ID. The gate summary prints no IDs, so someone must look it up.
- R-0004 §8.4 criterion 5 (identity table against the provider's schema dump) is open: the command is denied.
- R0b proves absence only if the token sees all Workers. It checks that the known two are listed, which a narrower grant could also satisfy.
- `tofu` and provider error messages go to public job logs.
- Merge access is effective access to the infra token: the workflow runs repository scripts with it (R-0004 §4.2).
- **Public names:** the real unrelated Worker names were pushed in the first commits of this branch and remain in the contract's "Changes" note and in the PR's commit history. Tests and docs now use made-up names.
- The listing schema is strict on purpose: a Cloudflare answer with a name it does not expect (for example a Worker name outside letters, digits, `-` and `_`, or a non-ASCII DNS name) fails the run before anything is applied.
- The approved list covers targets named by the repository. A forged state (needs the R2 token and the passphrase) could still make `plan` refresh another ID before the gate rejects it.
- Local only (reviewer's finding): `tofu validate` fails with `Unrecognized remote plugin message` under a very long `TMPDIR`.
- Harness denials during the task: a shell command containing `tofu version`; a file-tool write to the session scratchpad; and a shell command that edited R-0004, apparently matched on text inside it. I did not retry them: scratch went to `$TMPDIR/spectral-plane/T-0021/`, and R-0004 was edited with the file edit tool, with `sed` only deleting superseded line ranges.

## Proposals

- Deny the Cloudflare MCP tools to the worker and reviewer agents in the harness config. This worker's catalog listed them; I did not call them.
- `AGENTS.md` still lists IaC as open; FDN-018 closed it.
- R-0003 §8 decision 9 ("no Cloudflare credential on the agents' machine") no longer describes the harness; record that where R-0003 is next revised.
- A `workflow_dispatch` with no inputs on `infra.yml` would recover skipped runs without weakening any rule.
- A scheduled read-only drift plan, as its own task.
