# T-0013 result: deploy.yml fixed; every workflow file is parsed in CI

## Files changed

- `.github/workflows/deploy.yml`: the `skipped-note` command is now a block scalar. The command itself is unchanged.
- `scripts/deploy-guard`: the matching canonical text.
- `scripts/ci-local`: new step `8 workflow YAML`, and a `yaml:` header line naming the Ruby and Psych versions.
- `scripts/ci-local.test.sh`, `scripts/deploy-guard.test.sh`: fixtures.
- `work/README.md`, `README.md`: the new step and the Ruby requirement.

## New dependency and why (criterion 5)

**Ruby's Psych (`ruby -ryaml`)**, used by `ci-local` and one `deploy-guard.test.sh` check.

- Nothing to download, pin or verify: it ships with macOS (`/usr/bin/ruby` 2.6, Psych 3.1.0 here) and is preinstalled on `ubuntu-latest`. The CI log's `yaml:` header line shows the runner's versions.
- `actionlint` would check more (expressions, context availability) but needs a pinned binary download with checksum verification on both platforms. It is more than this fix needs; see Proposals.
- A missing `ruby` fails the step; it is never skipped.

## Criteria

| # | Met by |
| --- | --- |
| 1 | `deploy-guard.test.sh` "parsed deploy.yml: step ids and conditions" loads the file with Psych and compares the 12 step ids, in order, and every `if`. |
| 2 | `ci-local` step 8 parses every `.github/workflows/*.yml` and `*.yaml` with `parse_stream` (all documents). `ci-local.test.sh` copies the real `deploy.yml`, sees it pass, restores the original line 35 and sees step 8 fail with "mapping values are not allowed"; also invalid `.yml`, `.yaml` and second-document fixtures. These run in CI as part of step 2. |
| 3 | `deploy-guard` passes; `deploy-guard.test.sh` 268 passed (the 267 existing assertions plus the parse check). |
| 4 | Local output below; GitHub status is on the PR. |
| 5 | Above. |

## Audit of other `run:` lines

All `run:` values in both workflows were loaded with Psych and compared with their source lines: each is verbatim, so no other line is misparsed or truncated (for example at ` #`). No other change was needed.

```sh
ruby -ryaml -e 'Dir[".github/workflows/*.{yml,yaml}"].each { |f| src = File.read(f); YAML.safe_load(src)["jobs"].each { |_, job| job["steps"].each { |s| next unless s["run"]; s["run"].strip.lines.each { |l| abort "#{f}: not verbatim: #{l}" unless src.include?(l.strip + "\n") } } } }'
```

## Verification

Original `deploy.yml` from `origin/main` put back in the fixed tree, `scripts/ci-local --no-merge`, exit 1:

```text
invalid workflow YAML: (.github/workflows/deploy.yml): mapping values are not allowed in this context at line 35 column 27
FAIL  2 tests (default bash)
FAIL  6 deploy guard
FAIL  8 workflow YAML
ci-local: FAIL
```

`scripts/ci-local` at `bdd593c`, exit 0:

```text
yaml:       ruby 2.6.10, Psych 3.1.0
agent-identity tests (bash 5.3.20(1)-release): 203 checks passed, 0 failed
ci-local tests (bash 5.3.20(1)-release): 155 checks passed, 0 failed
deploy-guard.test: 268 passed, 0 failed
deploy-preflight.test: 10 passed, 0 failed
deploy-rollback.test: 14 passed, 0 failed
fresh.test: 8 passed, 0 failed
work-check tests (bash 5.3.20(1)-release): 168 checks passed, 0 failed
 Test Files  3 passed (3)
      Tests  57 passed (57)
ci-local: PASS
```

## How this was missed in T-0012

- No check parsed workflow YAML, and the guard compared text, so it pinned the defect.
- GitHub did report it: every T-0012 branch push had a failed run named `.github/workflows/deploy.yml` (for example 47044462239 at `6dd0b26`). I checked only `gh pr checks`, which does not list a run that has no jobs, and reported CI green. The same list should be checked after a workflow change: `gh run list --branch <branch>`.

## Limitations

- Syntax only. A file that parses can still be rejected by GitHub (schema, expressions, context availability). Psych also accepts duplicate keys, which GitHub rejects.
- The pipeline has still never run. Its next failure, if any, will be a first real execution.
- Nothing was deployed or rerun; no Cloudflare access.

## Proposals

- Add pinned `actionlint` in a later task to catch the rest of GitHub's workflow validation.
- Have delivery require a clean `gh run list --branch <branch>`, not only `gh pr checks`.
