---
task: T-0030
author: worker
---

Two worker sessions: the first wrote the change and checkpointed it, the second verified it. Both on 2026-12-08.

## Summary

`scripts/deploy-guard.test.sh` now runs its guard calls in parallel. On a 14-CPU Mac it takes 53 to 56 s, down from 260 s, with 535 passed and 0 failed both times. `scripts/deploy-guard` is unchanged. CI timings are below.

## Baseline

### GitHub CI (before)

Ten successful `work-check` runs of 2026-12-08, on `ubuntu-latest` (image `ubuntu-26.04`). Suite time is the timestamp of the `deploy-guard.test:` summary line minus that of the `clean-scratch.test:` line, which is the suite just before it.

| Run | Seconds |
| --- | --- |
| 47981873521 | 257.2 |
| 47980508065 | 246.9 |
| 47980500940 | 158.8 |
| 47978533029 | 260.5 |
| 47978525880 | 209.8 |
| 47975114507 | 157.9 |
| 47974791001 | 222.4 |
| 47974787813 | 258.0 |
| 47973632854 | 211.5 |
| 47973624034 | 264.5 |

The median is about 235 s, so a 60% cut means about 94 s or less.

### This Mac (before)

14 CPUs, Homebrew bash 5.3. The suite took 260 s (`time`: 79 s user, 160 s system). A scratch copy of the suite timed each call:

| Part | Calls | Total | Per call |
| --- | --- | --- | --- |
| Guard runs | 532 | 239.5 s | 450 ms |
| Fixture rebuilds | 505 | 18.2 s | 36 ms |

### Profile of one guard run

An unmodified fixture (15 files), averaged over 8 runs of a scratch copy of the guard with `echo "$EPOCHREALTIME name"` after each section:

| Section | ms |
| --- | --- |
| `check_deploy_workflow` | 150 |
| per-file loop (`check_header_use`, `check_logging`, configs, `package.json`) | 78 |
| `check_time_budget` | 49 |
| `check_sdk_only_sources` | 41 |
| `check_deploy_configs` | 33 |
| rest of `check_workflows` | 27 |
| `check_header_closure` | 22 |
| `check_tofu` (`infra-guard`) | 13 |
| `check_view_assets`, `check_artifact_origin` | 9 |

The cost is process creation. `check_deploy_workflow` and `check_time_budget` are about half of a run: they re-run `grep | awk` over `deploy.yml` for each of 12 steps, plus several `printf | grep` pipelines per step.

## Approach and why

Guard runs were 92% of the time and fixtures 7%, so cheaper fixtures alone could not reach the target. Parallel running leaves the guard untouched, so it was tried first. The executive agreed, on condition that the guard stays unchanged if this reaches the target, the worker count is bounded, the parent knows the expected cases and fails unless each reports exactly once, and the delivered code has no `eval`.

How the new harness works:

1. Cases are declared in order, as before. Each builds its fixture in its own directory, as a `cp -R` of a template built once. `passes` and `rejects` only queue the case, then leave the fixture directory so that later commands can't change it.
2. `min(online CPUs, 8)` workers split the queue by index. A worker runs the guard and records the output and exit status. It judges nothing.
3. The parent judges every queued case in order. Each needs exactly one result. An exit status of 125 or more (guard not started, or killed) is a failure, as is a worker that exits non-zero.
4. `EXPECTED_CHECKS=535` fails a run whose case list is shorter or longer than expected, for example an empty loop. It must be updated when cases are added. A committed list of labels was not used because of that upkeep, and because `shellcheck scripts/*` would reject a data file there.

Two cases needed small edits:

- "config outside the repository" now writes `../outside.jsonc`, since each fixture has its own parent directory.
- The "job limit 37 is within budget" check used to read the previous case's output. It is now `rejects LABEL MESSAGE ABSENT` and runs the guard again, so there are 533 guard runs instead of 532. The check count is still 535. The new form is stricter: it also requires a rejection with the header message.

## Acceptance criteria

| # | State |
| --- | --- |
| 1. 60% faster in CI | See "CI timings" |
| 2. Every case still runs | 535 checks before and after; ordered labels match, with one expected added line |
| 3. Equivalence | Not required, as the guard is unchanged. Done anyway for the fixtures |
| 4. At least 30 planted defects | 38 valid defects, each caught by both suites |
| 5. Failures are visible; deterministic | Demonstrated by injection |
| 6. `ci-local` and CI | See "`ci-local`" and "CI timings" |

### Case labels (criterion 2)

`labels-before.tsv` lists the 532 guard checks of the old suite in order: kind, label and, for `rejects`, the expected message, tab-separated and quoted with `printf %q`. The same two `printf` lines were added to `queue` in a scratch copy of the new suite:

```bash
printf 'passes\t%q\n' "$2" >>"$LOG"          # in queue, when $1 is passes
printf 'rejects\t%q\t%q\n' "$2" "$3" >>"$LOG" # otherwise
```

The new list has 533 lines. The whole difference:

```text
242a243
> rejects	job\ limit\ 37\ is\ within\ budget	differ\ from\ the\ required\ header
```

The other two of the 535 checks ("parsed deploy.yml: step ids and conditions" and "deploy-guard and smoke name the same origin") don't call the guard and are unchanged.

### Fixture equivalence (criterion 3, not required)

The old and new suites each ran with a recording stand-in for the guard. For every call it logged the fixture's files (with checksums and symlink targets), the git index, the guard's exit status and its output. The sorted record checksums are identical except for one extra record in the new suite: the second run on the "job limit 37" fixture, whose record appears once in the old log and twice in the new. This covers all 532 verdicts and messages.

To replay it, put these two files in one scratch directory, the first as `bin/deploy-guard`:

```bash
#!/usr/bin/env bash
# bin/deploy-guard: logs what the guard was given and what it answered.
PRODUCTION_ORIGIN=https://speck.page
tree=$(
  find . -path ./.git -prune -o -print | LC_ALL=C sort | while IFS= read -r p; do
    if [ -L "$p" ]; then echo "L $p -> $(readlink "$p")"
    elif [ -f "$p" ]; then echo "F $p $(cksum <"$p")"
    else echo "D $p"; fi
  done
  echo "-- index"
  git ls-files --cached
)
out=$("$BASH" "$REAL_ROOT/scripts/deploy-guard" "$@" 2>&1)
status=$?
printf '%s\n-- status %s\n%s\n' "$tree" "$status" "$out" >"$(mktemp "$RECORDS/r.XXXXXXXX")"
printf '%s\n' "$out"
exit "$status"
```

```bash
#!/usr/bin/env bash
# run.sh SUITE WORKTREE NAME: run SUITE with the recording guard.
set -u
d=$(cd "$(dirname "$0")" && pwd)
suite=$1 wt=$2 name=$3
mkdir -p "$d/$name/records"
cp "$wt/scripts/smoke" "$d/bin/smoke"
while IFS= read -r line; do
  case $line in
    'HERE=$(cd '*) printf 'HERE=%s/bin\n' "$d" ;;
    'ROOT=$(dirname '*) printf 'ROOT=%s\n' "$wt" ;;
    *) printf '%s\n' "$line" ;;
  esac
done <"$suite" >"$d/$name/suite.sh"
REAL_ROOT=$wt RECORDS=$d/$name/records TMPDIR=/tmp bash "$d/$name/suite.sh"
for f in "$d/$name/records"/r.*; do cksum <"$f"; done | LC_ALL=C sort >"$d/$name/sums"
wc -l <"$d/$name/sums"
```

Then run `run.sh OLD_SUITE WORKTREE old` and `run.sh WORKTREE/scripts/deploy-guard.test.sh WORKTREE new`, and `diff old/sums new/sums`. `OLD_SUITE` is `git show origin/main:scripts/deploy-guard.test.sh` saved to a file.

### Planted defects (criterion 4)

`defects.txt` holds 46 defects, each one rule weakened or removed in the guard. `defects.sh` plants each in its own copy of HEAD, checks that the text occurs exactly once, changes the guard and passes `bash -n`, and runs the old and new suites against it. `defects-report.txt` is its output, with both exit statuses and the failing labels per defect.

```text
defects: 38 valid, 8 missed, 0 invalid or regressed
```

- **Control** (unchanged guard): both suites pass.
- **38 valid:** both suites exit 1, both ran all 535 checks, every failure in the old suite is a violation let through or an expected message gone, and the new suite fails every case the old one failed.
- **One difference:** for `header-unchecked` the new suite also fails "job limit 37 is within budget" (the stricter form above).
- **Rules covered:** deploy workflow shape and steps (11), time budget (2), other workflows (2), missing `deploy.yml`, Wrangler config rules (3), dev flags and selected configs (3), `package.json` scripts (1), header module and its use (4), first import and console (3), static assets (4), SDK-only headers, artifact origin, TOML configs, missing header module.
- **Classification:** the first version of the runner called three of the 38 invalid. Two have labels that span two lines, which its line filter misread. In the third (`second-document-allowed`), `jq` reports an error on a fixture whose second document is `1`, once the one-object rule no longer stops there. The filter was corrected and the same logs reclassified with `REPORT_ONLY=1`. On a doctored copy of the logs, the corrected filter still rejects a "should pass" failure, a shell error, a failure only the old suite reports and a suite that stops early.

**Eight defects survive both suites.** These gaps existed before this task and are listed under follow-ups. A survivor means no case needs that rule; some may be covered by another rule that rejects the same input.

| Defect | What no case requires |
| --- | --- |
| `tabs-allowed` | the tab and carriage-return message |
| `reusable-workflow-allowed` | refusing local or reusable workflows |
| `u-escape-allowed` | refusing `\u` escapes in a workflow |
| `infra-guard-ignored` | `deploy-guard` failing when `infra-guard` fails |
| `preview-bucket-unchecked` | the prefix on `preview_bucket_name` |
| `login-script-allowed` | refusing a `login` script |
| `dev-vars-suffix-allowed` | refusing `.dev.vars.*` files |
| `no-config-allowed` | failing a tree with no Wrangler config |

### Failures are seen (criterion 5)

Each row was injected into its own scratch copy of the tree, on the Mac. Each exits 1 and leaves no temporary directory.

| Injected | What the suite reports |
| --- | --- |
| Wrong expected message; forbidden text present; passing case fails; violation passes | The label, the reason and the guard's output |
| A worker killed with SIGKILL or SIGTERM | `worker 3 stopped early (exit 137` or `143)` and every case without a result |
| A worker exits early with status 0 | Every case without a result |
| A worker exits early with status 1; all workers return at once | The same, naming the worker where its status is non-zero |
| Missing, duplicated or garbled result | `<label>: 0 results` or `2 results, expected 1` |
| Lost output of a `rejects` case | `<label>: output lacks ...` |
| Fixture deleted before its run | `<label>: the guard did not run to completion (exit 125)` |
| Guard prints the expected message, then is killed | `<label>: the guard did not run to completion (exit 137)` |
| Emptied loop; skipped case; extra case; nothing queued | `N checks ran, expected 535 (EXPECTED_CHECKS)` |
| A fixture edit that matches nothing | `fixture: '...' not found in ...` |

The first "passing case fails" injection passed: it added a `.env` file, which the fixture's `.gitignore` hides from the guard. With `wrangler.toml` instead, it failed as it should.

Other checks:

- **Interrupts:** Ctrl-C (INT to the process group), and TERM, HUP or INT, while cases run and while fixtures are built: no process of the suite remains and no temporary directory is left.
- **`EXIT` trap:** logged from a scratch copy, it runs once, in the parent. Workers don't run it.
- **Determinism:** five clean runs gave byte-identical output (55 to 56 s). A repeated failing run (a worker exiting early) was byte-identical too.

### `ci-local`

`TMPDIR=/tmp scripts/ci-local` on the Mac, base `origin/main` at `77a4026`:

```text
deploy-guard.test: running 533 cases, 8 at a time (14 CPUs)
deploy-guard.test: 535 passed, 0 failed
== summary (head cb2935b1f0f11dd6fb9cde8c92dc1acc1834b749) ==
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

## CI timings

Not yet recorded.

## How to verify

```bash
TMPDIR=/tmp bash scripts/deploy-guard.test.sh
shellcheck scripts/deploy-guard.test.sh work/tasks/T-0030-faster-guard-tests/defects.sh

# Criterion 4. Before the merge only, as the old suite comes from origin/main.
# About 75 minutes on a 14-CPU Mac.
mkdir -p "$TMPDIR/spectral-plane/T-0030"
d=$(mktemp -d "$TMPDIR/spectral-plane/T-0030/def.XXXXXX")
bash work/tasks/T-0030-faster-guard-tests/defects.sh "$d" 7

# CI suite time: the two summary lines.
scripts/agent-gh run view RUN --repo Danwakeem/spectral-plane --log | grep -E '(clean-scratch|deploy-guard)\.test: '
```

Output on the Mac:

```text
deploy-guard.test: running 533 cases, 8 at a time (14 CPUs)
deploy-guard.test: 535 passed, 0 failed
TMPDIR=/tmp bash scripts/deploy-guard.test.sh  101.97s user 247.70s system 657% cpu 53.184 total
```

## Limitations and follow-ups

- **More CPU time:** locally the new suite uses about 350 CPU-seconds (102 user, 248 system) against about 240 before (79, 160). It is much faster in wall time, but the gain depends on the machine having several CPUs. With one CPU it would be no faster.
- All fixtures now exist on disk at once (505 small repositories) until the suite ends.
- Follow-up: cut processes in `check_deploy_workflow` and `check_time_budget`, about half of each guard run. This would also speed the guard in `deploy.yml`, though only by a fraction of a second there.
- Follow-up: add cases for the eight surviving defects above, starting with `infra-guard-ignored`.
- Follow-up (scope item 3): no other shell suite has been checked for the same cause. From the ten CI logs, `infra-gate.test.sh` (about 30 to 47 s) is the next largest.

## Harness notes

- The shell scanner refused two harmless profiling commands as "dynamic-execution": one used `eval`, one set `PS4` for tracing.
- A harmless command was refused with only `Permission denied: shell`. It wrote the defect list from a heredoc. The executive found the cause: `opencode.jsonc` denies shell text matching `*wrangler* deploy*` and `*wrangler* secret*`, to stop remote Wrangler commands, and the defect text contains such strings as data. The worker stopped and reported it. On the executive's instruction the files were then written with the file tool and committed, and the runner is run by path. No rule changed.
- The file tools can't write under `$TMPDIR`, so scratch files there are created from the shell.

## Proposals

none
