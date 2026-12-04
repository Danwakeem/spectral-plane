---
task: T-0017
reviewer: independent reviewer
verdict: pass-with-notes
---

Final review: PR #32 at `b65e6371d36323661351f5dd2d241f79293378e9`, limited to criterion 3(b) per LES-007. `git status --short` showed only this uncommitted review; `git diff --check origin/main...HEAD` returned 0. The other criteria retain their round 1 findings at `1903103`.

## Criteria (round 1, unless noted)

1. **Manual — pass for the current inventory.** `infra/MANUAL.md:20–61` covers the account subdomain, both Workers, D1/R2, tags and alerts; `:65–95` identifies the deploy token and publish secrets and gives rotation steps; `:97–126` covers the GitHub environment; `:132–157` covers the PostHog key, billing and the flag wrapper. Cross-checked against R-0003 §8 decisions 1–6, 8, and 12–14; R-0004 §2.3, §3 and §9; and the T-0012–T-0014 results. The D1 ID and resource names match `workers/api/wrangler.jsonc:12–17`; the three names match `.github/workflows/deploy.yml:52–54`. `date -j -v+90d -f %Y-%m-%d 2026-12-03 +%F` returned `2027-03-03`. I read the full manual and checked for token prefixes followed by values, long hex strings and private-key markers (`grep -nE 'cfat_[A-Za-z0-9]{15,}|ph[xc]_[A-Za-z0-9]{15,}|[0-9a-fA-F]{32,}|BEGIN .*PRIVATE KEY' infra/MANUAL.md`: no matches). The ID is public, the key/hash examples are placeholders, and the rotation commands do not contain literal secrets. Dashboard-only facts (e.g. the $10 default alert and PostHog expiry) are reported facts, not independently read from the dashboards. See the Task D wording note below.
2. **GitHub drift — pass for the guarded workflow, subject to the secret-name ruling.** `scripts/infra-drift-github` live: environment list HTTP 200, branch policies HTTP 200, names HTTP 401; `no drift in environment, branch policy and reviewers; secret names NOT CHECKED`, exit **3**. No claim is made about the live names. The on-demand command, status distinction and founder-only completion are documented in `infra/MANUAL.md:113–126`. `bash scripts/infra-drift-github.test.sh`: **98 passed, 0 failed**. I reran every fixture in a scratch copy with per-case exit tracing: missing/renamed/extra environment, no/protected policy, added reviewer, extra branch, added tag, `main` as tag, missing rule type, wildcard, no rules, each of the three missing secrets, extra secret and new dot-reference all returned **1**; for every non-secret drift fixture the 401 variant still returned **1** and printed `NOT CHECKED`. The readable baseline and file/stdin inputs with matching names returned **0**; malformed/incomplete replies returned **1**. These runs used the unmodified checker.
3. **jq argv — pass (round 1); shadowing — pass (round 2).** A behavior-preserving argv leak in a scratch copy of `agent-flags` (`flag_id` passes the synthetic key via `jq --arg unused "$key"`) gave `FAIL: key in jq-argv of: ...`, **432 passed, 12 failed**, exit 1. Removing only `jq-argv` from the assertion loop with the leak still present gave **432 passed, 0 failed**. The round 1 scanner missed two static function definitions inside Bash condition lists; the round 2 parser catches both (evidence below).
4. **Direct execution — pass per ruling.** `scripts/agent-flags --help` and `bash scripts/agent-flags --help` both returned 0 under the review PATH, without loading a key. `git ls-files --stage --eol scripts/agent-flags` shows `100755` and `i/lf w/lf`. The founder's ENOENT is not reproduced; the workaround is in `workers/api/README.md:60` and `infra/MANUAL.md:157`.
5. **CI — pass.** `bash scripts/ci-local` in a scratch clone built a merge of `1903103` into `ddfe343` and exited 0 (`ci-local: PASS`; steps 1, 2, 4–8 passed, Bash 3.2 step N/A, 161 product tests passed). `scripts/agent-gh pr checks 32` returned two passing `work-check (ubuntu-latest)` jobs. `scripts/agent-gh run list --branch t-0017-tooling-followups --limit 10 --json headSha,workflowName,status,conclusion,url` showed both runs for the reviewed SHA completed successfully ([47382730884](https://github.com/Danwakeem/spectral-plane/actions/runs/47382730884), [47382742677](https://github.com/Danwakeem/spectral-plane/actions/runs/47382742677)); the older two runs also succeeded.

## Adversarial checks

Scratch work was outside the repo under `$TMPDIR/spectral-plane/T-0017/reviewer.Lg3fKx`. Tests and mutants ran on an allowlisted tool/stub PATH led by a failing `say` sentinel. Each command ran in an isolated process group with group cleanup; the sentinel was never called. A final `ps -axo pid,pgid,command` check showed no remaining reviewer scratch or `workerd` processes. The live curl stub forwarded only the three exact public GitHub GET URLs. Offline drift used fixture curl; local CI permitted curl only to the loopback smoke server.

**Round 2 evidence**

- Baseline `bash scripts/shadowing.test.sh` on Homebrew Bash `5.3.20(1)-release`: **50 passed, 0 failed**, exit 0, including command-name lookups on the reviewer's normal search path (lookup only).
- In separate scratch copies, added a Bash shebang and each line below to `scripts/sub/extensionless`. `bash -n scripts/sub/extensionless` returned 0 for each. `bash scripts/shadowing.test.sh` returned 1 each time and reported `sub/extensionless: grep` (**49 passed, 1 failed**).
  ```bash
  if grep() { :; }; then :; fi
  while function grep { :; }; false; do :; done
  :; x=1; grep() { :; }; y=2
  :; x=1; function grep { :; }; y=2
  ```
  An additional fixture with the name split by a backslash-newline (`gr\` followed by `ep() { :; }`) was also caught.
- With `grep() {` instead, `bash -n` returned 2 and the suite returned 1, reporting `sub/extensionless: cannot parse`. This exercises the repository scan's exit status, not just its internal fixture.
- `scripts/shadowing.test.sh:24` invokes `--pretty-print` with `BASH_ENV` removed, and `:133–137` checks for a marker if the script body runs. The original suite passed; a scratch-only mutant that executed just the known harmless marker fixture (not any other scanned file) failed with `FAIL: parsing a script ran it`. A separate marker in a synthetic `BASH_ENV` supplied only to the parser path was absent. The `say` sentinel remained untouched in round 2; no reviewer scratch process remained.
- `scripts/agent-gh run list --branch t-0017-tooling-followups --limit 10 --json headSha,workflowName,status,conclusion,url` showed both `b65e637` runs completed successfully ([47385708236](https://github.com/Danwakeem/spectral-plane/actions/runs/47385708236), [47385717213](https://github.com/Danwakeem/spectral-plane/actions/runs/47385717213)); `scripts/agent-gh pr checks 32` reported both jobs passing. `scripts/agent-gh run view 47385708236 --log` showed Bash `5.3.9(1)-release`, `shadowing.test: 50 passed, 0 failed`, and `ci-local: PASS`.

## Alignment

The manual and read-only checker serve FDN-018 without adding IaC or a GitHub credential. Live reads and local fixtures respect AP-025; the checker tests for no human-review gate without modifying deployment behavior (AP-024). The updated scan and regression fixtures implement AP-017 without executing the scripts being scanned. The stub-only runtime PATH remains the primary LES-010 control.

## Blocking issues

None. The round 1 condition-list false green is closed by the parser and the regression fixtures above.

## Suggestions

- Accepted trade-off: code stored in strings, backquotes or here-documents is not parsed as shell code (`scripts/shadowing.test.sh:18–21`, `result.md` round 2). Keep running generated helpers with the stub-only PATH. The parser needs a Bash with `--pretty-print`; verified on the two Bash 5.3 versions above, not stock macOS Bash 3.2.
- Clarify `infra/MANUAL.md:163`: “the rest of this file stay manual” reads as including Worker existence, which R-0004 §3 (`:134–139`) assigns to OpenTofu at adoption. This does not change today's manual inventory.
- Document the checker's dependence on the canonical dot-form secret references. `scripts/infra-drift-github:178–185` ignores `secrets['NEW_SECRET']`; with that expression added to the preflight step's `env` in a scratch workflow and the original three names in the readable fixture, Ruby Psych parsed the YAML, but the checker returned 0 (`secret names: checked (3)`). I verified criterion 2 against the present guard-pinned `deploy.yml` (`scripts/deploy-guard:176–223`), not a general Actions expression parser. If the workflow guard ever accepts bracket syntax, update the extraction and tests together.
